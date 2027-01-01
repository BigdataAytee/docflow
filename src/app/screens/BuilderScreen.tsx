/**
 * The builder, wired (§G).
 *
 * Draft state lives here; the words, the validation and the page layout live
 * where they already did. Three rules shape it:
 *
 *  · **Draft saving is never blocked** (§G, Rule #1). Every commit is an
 *    `updateDraft`, and `canSaveDraft` is deliberately `true` — validation
 *    only ever gates ISSUE.
 *  · **A failed commit never shows "Saved."** `lastSavedAt` is set after the
 *    repository resolves, not before it is called (§C).
 *  · **Issue freezes the reference and the labels together, once** (§M). That
 *    is `issueDocument` plus one `issue` write; nothing here composes a
 *    reference or a label on its own.
 */

import { inTheBook } from '../../domain/customers/former'
import { flushSync } from 'react-dom'

import { asLettered, fromLetter, writtenFor } from '../../features/documents/onLetter'
import { mustCancelFirst } from '../assistant/correct'
import { paperOf } from '../../features/documents/onPaper'
import { asFollowing, leftAfter, orderOf, serialsOf } from '../../domain/deliveries/ledger'
import type { AgainstOrder } from '../../features/deliveries/GoodsRows'
import { rememberStep, takeStep } from '../../features/documents/builderStep'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { firstOf, readOrder } from '../../domain/requests/orderLayout'
import { statedTotal } from '../../domain/requests/orderMoney'
import { shownTotalOf } from '../derive'
import { formatMoney } from '../../features/customers/formatMoney'
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'

import { useCompany } from '../context'
import { useAppData } from '../store'
import { NotHere, Relies, Unavailable } from '../Unavailable'
import { useStillReading } from '../nearby'
import { HOME, documentPath, editDocumentPath, requestPath, settingsPath } from '../paths'
import { requestBehind } from '../../domain/requests/convert'
import { deviceId } from '../device'
import { DOCUMENT_TYPES, type DocumentType } from '../../domain/documents/types'
/*
 * The SENTENCE form: "Payment for invoice INV-0004" puts the word inside a
 * sentence, and §D cases that by locale rather than by the call site. The
 * standalone form would print "Payment for Invoice INV-0004".
 */
import {
  label as typeLabel,
  labelInSentence as typeInSentence,
  numberingPrefix,
  displayLabels,
} from '../../domain/locale/profile'
import { format } from '../../domain/locale/data/strings'
import { percentToPpm } from '../../domain/money/money'
import { invoiceOutstanding } from '../../domain/payments/ledger'
import { regionProfile } from '../../features/settings/region'
import {
  type BuilderState,
  clampStep,
  stepKeysFor,
  committed,
  edit,
  goToStep,
  type DocumentDraft,
  validateForIssue,
} from '../../features/documents/builder'
import { BuilderShell } from '../../features/documents/BuilderShell'
import { LivePreview } from '../../features/documents/LivePreview'
import { IssueError, issueDocument } from '../../features/documents/issue'
import {
  type Design,
  composableOf,
  composeOptionsOf,
  designOf,
  draftOf,
} from '../../features/documents/composition'
import { type Money, money } from '../../domain/money/money'
import { NewReceiptSheet } from '../../features/payments/NewReceiptSheet'
import { ReceiptStart } from '../../features/payments/ReceiptStart'
import { OwedPicker } from '../../features/payments/OwedPicker'
import { InvoicePicker } from '../../features/payments/InvoicePicker'
import { PayInvoice } from '../../features/payments/PayInvoice'
import { SignaturePad } from '../../features/signature/SignaturePad'
import { availableMethods } from '../../features/payments/methods'
import { invoiceForPaidQuotation, quotationIsPayable } from '../../features/payments/quotationPaid'
import {
  cashSalePaymentKeyFor,
  cashSaleSplit,
  invoiceForCashSale,
  saleTotal,
} from '../../features/payments/cashSale'
import { recordPayment as recordPaymentCommand } from '../../features/payments/record'
import type { DocumentRecord } from '../../data/repositories'
import {
  type SettleableInvoice,
  frozenPicture,
  receiptKeyFor,
  receiptRecordFor,
  settleableInvoices,
  startReceipt,
} from '../../features/payments/receiptFlow'
import type { ComposableDocument } from '../../pdf/compose'
import type { Customer } from '../../data/repositories'
import { SkeletonList } from '../../ui'
import { StepBody } from './builderSteps'
import { billedInvoices, documentsOf, issueContextOf, totalOf } from '../derive'
import { nextSequence } from '../../features/documents/reference'
import { offeredReference } from '../../features/documents/draftReference'
import { CURRENCY_CODES } from '../../domain/locale/data/currencies'
import { localDay, todayIso } from '../../domain/dates/calendar'
import { usableMethodCount } from '../../features/payments/readiness'
import { titleOf } from '../../domain/requests/title'
import { sameDocument } from '../../domain/documents/same'
import { AlreadyMade } from '../../features/documents/AlreadyMade'
import { addOnce } from '../addOnce'

/**
 * The next reference that is not already taken, for one type (§M).
 *
 * Every issue path used to work this out as "how many of this type exist,
 * plus one", which is the next free number only while nothing has ever been
 * removed and nobody has ever typed their own. Void one of five invoices and
 * the count says four, so the next document is offered INV-0004 — which
 * exists, and which §M's unique constraint refuses at the worst possible
 * moment, with the customer waiting.
 *
 * Asked in one place now, so the four callers cannot drift apart.
 */
const sequenceFor = (documents: readonly DocumentRecord[], type: DocumentType): number =>
  nextSequence(documentsOf(documents, type).map((row) => row.issuedReference))

const isDocumentType = (value: string | undefined): value is DocumentType =>
  value !== undefined && (DOCUMENT_TYPES as readonly string[]).includes(value)

/** `/new/:type` — makes the draft once, then hands over to `/edit/:id`. */
export function NewDocumentScreen() {
  const { type } = useParams<{ type: string }>()
  const { company, customers, actions } = useAppData()
  const navigate = useNavigate()
  const started = useRef(false)
  /*
   * LINES FROM A SPOKEN OR PHOTOGRAPHED DOCUMENT (§N).
   *
   * They ride in route state rather than on the record, for the same reason
   * `created` does: this is a fact about how somebody ARRIVED, and the draft
   * they land on is an ordinary draft afterwards.
   *
   * They have already been through the review screen — `CaptureSheet` hands
   * back only what `confirm` produced — so by the time they reach here a
   * person has seen every one of them. Nothing extracted takes this route
   * without that.
   */
  const captured = useLocation().state as {
    capturedItems?: readonly {
      description: string
      quantityMilli: number
      unitPriceMinor?: number
      unit?: string
    }[]
    capturedCustomerName?: string
    /**
     * A picture nothing could read, on its way to the line it belongs to
     * (§N, §G step 2).
     *
     * §N keeps a gallery wherever recognition is absent — the web app and the
     * ladder's Tier C both — and the picture only earns that entry point if
     * it survives the trip. It arrives already shrunk to what a line item
     * stores; what is left to do here is write the asset and point the line
     * at it.
     */
    capturedPhotoDataUrl?: string
  } | null

  // §G: a receipt is evidence of a payment, so starting one records the
  // payment first. Every other type starts as an empty draft.
  const needsPaymentFirst = type === 'receipt'

  useEffect(() => {
    if (started.current || needsPaymentFirst || !isDocumentType(type) || company === null) return
    started.current = true
    const lines = captured?.capturedItems ?? []
    const picture = captured?.capturedPhotoDataUrl
    /*
     * THE NAME THAT WAS HEARD, matched against the book (§N, §G step 1).
     *
     * EXACT, after trimming and case — never a near match. §N's "missing
     * fields stay blank" is about not guessing, and a loose match here would
     * not leave a field blank, it would put the WRONG customer on an invoice
     * and sit behind a name that looks right. "Ade" matching "Ade Stores" is
     * convenient until the book also holds "Ade Motors".
     *
     * A MATCH IS WRITTEN WITH THE LINES AND NOWHERE ELSE, because a name
     * without lines cannot arrive: the review screen's confirm is disabled
     * until a line has a description, and the only other way out of that
     * sheet is "Continue manually", which carries nothing. A branch for it
     * would be a branch nothing can reach.
     *
     * Anything that does not match is carried to the builder instead, where
     * the picker opens holding it: substring search finds the near ones and
     * "+ Add <name>" makes the new one in a tap. Nothing is written to the
     * customer book on the way — §N: nothing "updates a customer without
     * confirmation", and a mis-heard name must not leave a record behind.
     */
    const heard = captured?.capturedCustomerName?.trim()
    const sameName = (name: string) =>
      name.trim().toLocaleLowerCase() === (heard ?? '').toLocaleLowerCase()
    const known =
      heard === undefined || heard === ''
        ? undefined
        : inTheBook(customers).find((row) => sameName(row.name))
    const unmatched = known === undefined && heard !== undefined && heard !== '' ? heard : undefined
    void actions
      .createDraft(type, company.currency, company.defaultSignatureAssetId ?? undefined)
      .then(async (created) => {
        /*
         * The spoken lines, written onto the draft that was just made.
         *
         * A second write rather than a field on `createDraft`: every other
         * caller makes an EMPTY draft, and widening that signature for one
         * route would put a capture-shaped parameter on the path every
         * ordinary new document takes.
         *
         * Money is not carried — the lines hold quantities and unit prices
         * and the builder's own `computeTotals` does the arithmetic, like
         * every other path (Rule #3).
         */
        if (lines.length > 0) {
          /*
           * THE ASSET IS WRITTEN FIRST, and only the id it comes back with
           * reaches the line — the same order as the signature pad and the
           * per-line camera (§P). A line pointing at an asset the repository
           * never accepted prints a broken thumbnail on a document that
           * claims to show the goods.
           *
           * It goes on the FIRST line because that is the line somebody typed
           * from it: the review screen offers one line under the picture, so
           * the picture and the words it produced stay together.
           */
          const photoAssetId =
            picture === undefined
              ? undefined
              : (await actions.storeAsset('item_photo', picture)).id

          await actions.updateDraft(created.id, {
            ...(known === undefined ? {} : { customerId: known.id }),
            lineItems: lines.map((line, index) => ({
              id: `line_heard_${index}`,
              description: line.description,
              quantityMilli: line.quantityMilli,
              ...(line.unitPriceMinor === undefined
                ? {}
                : { unitPriceMinor: line.unitPriceMinor }),
              ...(line.unit === undefined ? {} : { unit: line.unit }),
              ...(index === 0 && photoAssetId !== undefined
                ? { imageAssetId: photoAssetId }
                : {}),
              taxable: true,
            })),
          })
        }
        return created
      })
      .then((created) => {
        // `created` rides along so the builder's header can say "New
        // invoice" rather than the draft's reference. It is a fact about how
        // somebody ARRIVED, which no record field can carry: a draft opened
        // from the list tomorrow is the same row, and is not new.
        navigate(editDocumentPath(created.id), {
          replace: true,
          state: {
            created: true,
            /*
             * The heard name nobody in the book answers to, handed to the
             * step that can do something about it. It is a fact about how
             * somebody ARRIVED, like `created` — not a field on the record,
             * because the draft has no name field: a document points at a
             * CUSTOMER, and there is not one yet.
             */
            ...(unmatched === undefined ? {} : { heardCustomerName: unmatched }),
          },
        })
      })
  }, [type, needsPaymentFirst, company, customers, actions, navigate, captured])

  if (!isDocumentType(type)) return <Navigate to={HOME} replace />
  if (needsPaymentFirst) {
    return (
      <Relies on={['payments', 'creditNotes']}>
        <NewReceiptFlow />
      </Relies>
    )
  }
  return <NewDocumentSkeleton />
}

/**
 * `/new/receipt` — §G's "starting one from Home records a payment first,
 * optionally linked to an invoice or standing alone, never inventing a
 * duplicate invoice".
 *
 * The order is structural, not a convention: the payment is written, and the
 * draft is derived from what came back. There is no path through this
 * component that produces a document without a payment behind it, which is
 * what makes §V's "issuing or resharing its receipt never increments income"
 * true by construction.
 */
function NewReceiptFlow({ today = todayIso() }: { today?: string }) {
  const { profile, strings } = useCompany()
  /**
   * The quotation this route was opened for, if it was (§G).
   *
   * The quotation's own "They've paid" navigates here with its id rather than
   * doing any of the work itself, so there is exactly one implementation of
   * the journey and the two doors cannot drift apart.
   */
  const openedForQuotation = (useLocation().state as { quotationId?: string } | null)?.quotationId
  const { company, customers, documents, payments, creditNotes, assets, loading, actions } =
    useAppData()
  const navigate = useNavigate()

  const [problem, setProblem] = useState<string | null>(null)
  /*
   * WHERE IN THE TWO PATHS THIS IS.
   *
   * `start` asks the one question that divides the journeys; `owed` picks a
   * debtor; `form` is the form, which asks a different first question
   * depending on how it was reached (§G, Rule #1).
   *
   * The owner built this app and could not work out how to create a receipt,
   * because the form opened on "Who paid?" — a list of existing customers —
   * which is the wrong first question for cash from somebody not in the book.
   */
  const [step, setStep] = useState<'start' | 'owed' | 'invoice' | 'pay' | 'form'>('start')
  const [mode, setMode] = useState<'owed' | 'cash'>('cash')
  const [payerId, setPayerId] = useState('')
  /** Path A's chosen bill, and the mark that will print on its receipt. */
  const [invoiceId, setInvoiceId] = useState('')
  /** The quotation this began as, so the receipt can name all three (§G). */
  const [fromQuotation, setFromQuotation] = useState<string | null>(null)
  const [signatureAssetId, setSignatureAssetId] = useState<string | undefined>(undefined)
  const [signProblem, setSignProblem] = useState<string | null>(null)
  // One id per submission, so a double tap collapses onto one payment and one
  // receipt rather than two of each (§M). Cleared only on a failure.
  const submission = useRef<string | null>(null)
  const busy = useRef(false)

  const invoices = useMemo<SettleableInvoice[]>(
    () =>
      documents
        .filter(
          (document) =>
            document.type === 'invoice' &&
            document.customerId !== undefined &&
            document.status !== 'draft' &&
            document.status !== 'void',
        )
        .map((document) => ({
          id: document.id,
          customerId: document.customerId ?? '',
          reference:
            document.issuedReference ??
            `${company?.numberingPrefixes?.[document.type] ?? numberingPrefix(profile, document.type)}-…`,
          outstanding: invoiceOutstanding(
            document.id,
            totalOf(document),
            payments,
            creditNotes.filter((note) => note.invoiceId === document.id),
          ),
          /*
           * ENOUGH TO RECOGNISE THE BILL BY, and to print its receipt.
           *
           * The date and the goods are what a trader remembers; the face
           * value beside the balance is what says a part payment already
           * happened. The same three go onto the receipt at issue, so what
           * was picked from and what gets printed cannot disagree.
           */
          issueDate: document.issueDate ?? today,
          total: totalOf(document),
          lineItems: document.lineItems,
        })),
    [documents, payments, creditNotes, company, profile, today],
  )


  /*
   * ONE IMPLEMENTATION FOR BOTH PATHS.
   *
   * The two entries differ only in how the payer is named — picked from the
   * debtors list, or typed and matched. Everything after that is identical
   * and must stay identical: the payment is written first and on its own, the
   * receipt is derived from what the repository acknowledged, and §V's
   * "issuing or resharing a receipt never increments income" holds because a
   * receipt can never be the thing that records money.
   */
  const recordAndDraw = (input: {
    customerId: string
    amount: Money
    paidAt: string
    method: string
    reference?: string
    invoiceId?: string
  }): void => {
    /*
     * THE DOUBLE-TAP GUARD IS THE CALLER'S, not this function's.
     *
     * It used to be the first line here, and the typed-name path sets `busy`
     * before it can resolve the customer — so this returned immediately and
     * the payment was never written. A guard that both halves try to own is a
     * guard one of them loses.
     */
    setProblem(null)
    submission.current ??= `sub:${deviceId()}:${Date.now()}`

    const chosen = invoices.find((invoice) => invoice.id === input.invoiceId)
    let started
    try {
      started = startReceipt({
        paymentId: submission.current,
        customerId: input.customerId,
        amount: input.amount,
        paidAt: input.paidAt,
        method: input.method,
        ...(input.reference === undefined ? {} : { reference: input.reference }),
        ...(chosen === undefined
          ? {}
          : {
              invoiceId: chosen.id,
              // The total the allocation is capped against is the
              // BALANCE, not the face value: an earlier part payment
              // already took its share (§K).
              invoiceTotal: chosen.outstanding,
              existingPayments: [],
            }),
      })
    } catch (cause) {
      busy.current = false
      submission.current = null
      setProblem(
        format(strings.newReceipt.failed, {
          reason: cause instanceof Error ? cause.message : String(cause),
        }),
      )
      return
    }

    // The repository mints the real id; the one `startReceipt` built the
    // allocations against was only ever a local handle.
    const { id: _localId, ...withoutId } = started.payment
    const { paymentKey } = started
    void actions
      // The payment, first and on its own. Nothing below runs until the
      // repository has acknowledged it (§M).
      .recordPayment(withoutId, paymentKey)
      .then((recorded) =>
        actions.createDraftWithKey(
          receiptRecordFor({
            payment: recorded,
            description:
              chosen === undefined
                ? strings.newReceipt.lineStandalone
                : format(strings.newReceipt.lineAgainst, {
                    label: typeInSentence(profile, 'invoice'),
                    reference: chosen.reference,
                  }),
            ...(chosen === undefined ? {} : { linkedInvoiceId: chosen.id }),
            /*
             * The balance BEFORE this payment, so the receipt can freeze
             * what is left after it (§I, Rule #5).
             *
             * `chosen.outstanding` is the same figure the allocation was
             * capped against a few lines up, so the money the receipt
             * reports and the money the ledger moved cannot disagree.
             */
            ...(chosen === undefined
              ? {}
              : {
                  invoiceOutstandingBefore: chosen.outstanding,
                  /*
                   * THE WHOLE PICTURE, frozen at issue (Rule #5).
                   *
                   * The invoice's own goods, so the receipt says what the
                   * money was for; its face value and what had already
                   * arrived, so the customer holding the PDF can add the
                   * three figures up and get the balance printed beneath.
                   */
                  invoiceLineItems: chosen.lineItems,
                  invoiceTotal: chosen.total,
                }),
          }),
          receiptKeyFor(recorded.id),
        ),
      )
      .then((created) => navigate(editDocumentPath(created.id), { replace: true }))
      .catch((cause: unknown) => {
        busy.current = false
        submission.current = null
        setProblem(
          format(strings.newReceipt.failed, {
            reason: cause instanceof Error ? cause.message : String(cause),
          }),
        )
      })
  }

  /**
   * The accepted quotations, offered beside the debtors (§G).
   *
   * Money agreed and not yet billed is the same situation as an unpaid
   * invoice from the payer's side. Leaving them out meant the owner had to
   * know that a quotation must be converted before it can be paid for — a
   * step the app can take itself, and does.
   */
  const payableQuotations = useMemo(() => {
    /*
     * ONE THAT HAS ALREADY BEEN BILLED IS NOT OFFERED (§N).
     *
     * Found by walking it: picking a quotation that had been paid for landed
     * on a form with the amount at zero, "This clears it" underneath, and a
     * button that could not be pressed. §N's rule is that an unavailable
     * capability is SAID — not offered and then blocked at the end of a
     * journey somebody has already taken.
     *
     * Once an invoice exists from it, the debt lives on THAT document: part
     * paid, it appears among the debtors like any other; settled, there is
     * nothing to pay. Either way the quotation row is redundant, and the
     * redundant version is the one that misleads.
     */
    const billed = new Set(
      documents.flatMap((document) =>
        document.type === 'invoice' && document.convertedFromId !== undefined
          ? [document.convertedFromId]
          : [],
      ),
    )
    return documents.flatMap((document) =>
      quotationIsPayable(document) &&
      document.customerId !== undefined &&
      !billed.has(document.id)
        ? [
              {
                id: document.id,
                customerId: document.customerId,
                reference: document.issuedReference ?? '',
              total: totalOf(document),
            },
          ]
        : [],
    )
  }, [documents])

  /*
   * The region's own date format, so a picked row reads like the printed
   * page (§D). Resolved the way the composed document resolves it, rather
   * than a second table beside it.
   */
  const receiptDateFormat = useMemo(() => {
    try {
      return regionProfile(company?.localeRegion ?? '').dateFormat
    } catch {
      return undefined
    }
  }, [company])

  /**
   * A PAID QUOTATION BECOMES A BILL AND ITS EVIDENCE (§G, §K, §V).
   *
   * THE INVOICE IS ALWAYS CREATED, and that is the load-bearing decision. A
   * receipt hanging off a quotation would be evidence of money against a
   * document that never billed anybody: the sale would appear in nothing that
   * was invoiced, the customer's balance would be computed from thin air, and
   * an OFFER would have a payment attached to it. So the offer becomes a bill
   * first, in full, and the payment settles the bill.
   *
   * ONE IMPLEMENTATION FOR BOTH DOORS. The quotation's own "They've paid" and
   * the picker's accepted-quotation row both land here — the first by
   * navigating to this route with the id in tow, the second by calling it
   * directly. "Both entry points produce the same thing" is then true by
   * construction rather than by test, which is the only way it stays true.
   *
   * It ends on Path A's page for the new invoice, so a part payment needs no
   * special case: the amount is prefilled to the whole bill and anybody who
   * changes it gets the balance printed and chased like any other debt.
   */
  const payQuotation = (quotationId: string): void => {
    if (busy.current || company === null) return
    const quotation = documents.find((row) => row.id === quotationId)
    if (quotation === undefined) return
    busy.current = true
    setProblem(null)

    let billed
    try {
      billed = invoiceForPaidQuotation(
        { ...quotation, lineItems: quotation.lineItems, id: quotation.id },
        today,
      )
    } catch (cause) {
      busy.current = false
      setProblem(
        format(strings.newReceipt.failed, {
          reason: cause instanceof Error ? cause.message : String(cause),
        }),
      )
      return
    }

    void actions
      .createDraftWithKey(
        {
          type: 'invoice',
          status: 'draft',
          currency: billed.invoice.currency,
          ...(quotation.customerId === undefined ? {} : { customerId: quotation.customerId }),
          lineItems: billed.invoice.lineItems,
          issueDate: billed.invoice.issueDate ?? today,
          ...(billed.invoice.dueDate === undefined ? {} : { dueDate: billed.invoice.dueDate }),
          totalMinor: quotation.totalMinor,
          /*
           * THE LINK, ON THE NEW DOCUMENT. §G's conversion rule: the
           * quotation is never written to, so an offer somebody accepted
           * keeps saying exactly what it said.
           */
          convertedFromId: billed.convertedFromId,
          /* The rates it was quoted at, so the bill asks for the quoted price. */
          ...(quotation.taxRatePpm === undefined ? {} : { taxRatePpm: quotation.taxRatePpm }),
          ...(quotation.discountRatePpm === undefined
            ? {}
            : { discountRatePpm: quotation.discountRatePpm }),
        },
        billed.idempotencyKey,
      )
      .then(async (invoice) => {
        /*
         * Issued through the ordinary path, and only if it is not already.
         *
         * THE REPLAY RETURNS THE ORIGINAL, not the current record: §M's
         * idempotency log hands back whatever the first run produced, which
         * was a DRAFT with no reference. Trusting its status meant a second
         * tap tried to issue an invoice that was already issued — the
         * lifecycle refused, the flow stopped, and because the picker draws
         * no error the owner saw a tap that did nothing at all.
         *
         * So the live record decides. On the first run it is not in
         * `documents` yet and the returned draft is the truth; on a replay it
         * is, and it says issued.
         */
        const live = documents.find((row) => row.id === invoice.id) ?? invoice
        if (live.status === 'draft') {
          const issued = issueDocument({
            draft: draftOf(invoice),
            currentStatus: invoice.status,
            /*
             * The same exemption the cash sale's bill gets, for the same
             * reason (§J, §K): this is the record of an agreement the
             * customer is settling in front of you, not a bill about to be
             * sent to somebody with no way to pay it. Refusing it would lose
             * the act — and losing it is the failure this path exists to fix.
             */
            context: {
              enabledPaymentMethodCount: 1,
              usablePaymentMethodCount: 1,
              paymentIsRecorded: false,
              signatureRequired: false,
            },
            profile,
            prefix: company.numberingPrefixes?.invoice ?? numberingPrefix(profile, 'invoice'),
            sequence: sequenceFor(documents, 'invoice'),
            fromReservedBlock: false,
            deviceId: deviceId(),
            issuedAt: new Date().toISOString(),
            ...(quotation.discountRatePpm === undefined
              ? {}
              : { discountRate: quotation.discountRatePpm }),
            ...(quotation.taxRatePpm === undefined ? {} : { taxRate: quotation.taxRatePpm }),
          })
          await actions.issue(invoice.id, {
            reference: issued.reference,
            frozenLabels: issued.frozenLabels,
            totalMinor: issued.totals?.payable.minor ?? quotation.totalMinor,
          })
        }
        return invoice
      })
      .then((invoice) => {
        busy.current = false
        setPayerId(quotation.customerId ?? '')
        setInvoiceId(invoice.id)
        setFromQuotation(quotationId)
        setStep('pay')
      })
      .catch((cause: unknown) => {
        busy.current = false
        setProblem(
          format(strings.newReceipt.failed, {
            reason: cause instanceof Error ? cause.message : String(cause),
          }),
        )
      })
  }

  /*
   * ARRIVING WITH A QUOTATION SKIPS THE CHOOSER.
   *
   * Somebody who pressed "They've paid" on a specific offer has already said
   * who is paying and what for; asking again on the next screen would be the
   * app forgetting what it was just told (Rule #1).
   *
   * Guarded by a ref rather than by state, so a re-render cannot bill the
   * same quotation twice while the first write is still in flight — the
   * idempotency key would collapse them, but a second run would still walk
   * the flow forward under the owner's thumb.
   */
  const startedFromQuotation = useRef(false)
  useEffect(() => {
    if (openedForQuotation === undefined || startedFromQuotation.current) return
    if (loading || company === null) return
    startedFromQuotation.current = true
    payQuotation(openedForQuotation)
    /*
     * `payQuotation` is deliberately not a dependency: it is recreated every
     * render and depends on nothing that changes this decision. The ref is
     * what makes the effect run once, not the dependency list.
     */
  }, [openedForQuotation, loading, company])

  /** Path A's chosen bill, and the customer it belongs to. */
  const chosenInvoice = invoices.find((invoice) => invoice.id === invoiceId)
  const payer = customers.find((row) => row.id === payerId)
  const signatureUrl =
    signatureAssetId === undefined
      ? undefined
      : assets.find((asset) => asset.id === signatureAssetId)?.dataUrl

  /*
   * PATH A, END TO END, FROM ONE BUTTON (§G, §K, §V).
   *
   * Payment, receipt, issue, PDF — in that order, and with nothing asked in
   * between. The order is structural: the payment is written first and on its
   * own, the receipt is derived from what the repository acknowledged, and
   * the issue freezes what the customer will hold. A receipt can never be the
   * thing that records money, so §V's "issuing or resharing never increments
   * income" stays true by construction.
   *
   * IT ISSUES RATHER THAN LEAVING A DRAFT. The owner asked for "tapping it
   * writes the payment and issues the receipt immediately, then shows the
   * PDF" — a draft would mean the customer standing there is handed nothing,
   * and a second, unexplained step before the thing they came for.
   */
  const payAndIssue = (input: {
    amount: Money
    paidAt: string
    method: string
    reference?: string
  }): void => {
    if (busy.current || chosenInvoice === undefined || company === null) return
    busy.current = true
    setProblem(null)
    submission.current ??= `sub:${deviceId()}:${Date.now()}`
    const invoice = chosenInvoice

    let started
    try {
      started = startReceipt({
        paymentId: submission.current,
        customerId: payerId,
        amount: input.amount,
        paidAt: input.paidAt,
        method: input.method,
        ...(input.reference === undefined ? {} : { reference: input.reference }),
        invoiceId: invoice.id,
        // Capped against the BALANCE, not the face value: an earlier part
        // payment already took its share (§K).
        invoiceTotal: invoice.outstanding,
        existingPayments: [],
      })
    } catch (cause) {
      busy.current = false
      submission.current = null
      setProblem(
        format(strings.newReceipt.failed, {
          reason: cause instanceof Error ? cause.message : String(cause),
        }),
      )
      return
    }

    const { id: _localId, ...withoutId } = started.payment
    const { paymentKey } = started
    void actions
      .recordPayment(withoutId, paymentKey)
      .then((recorded) =>
        actions.createDraftWithKey(
          {
            ...receiptRecordFor({
              payment: recorded,
              description: format(strings.newReceipt.lineAgainst, {
                label: typeInSentence(profile, 'invoice'),
                reference: invoice.reference,
              }),
              linkedInvoiceId: invoice.id,
              invoiceOutstandingBefore: invoice.outstanding,
              invoiceLineItems: invoice.lineItems,
              invoiceTotal: invoice.total,
            }),
            ...(signatureAssetId === undefined ? {} : { signatureAssetId }),
          },
          receiptKeyFor(recorded.id),
        ),
      )
      .then(async (created) => {
        /*
         * ISSUED THROUGH THE ORDINARY PATH, not a shortcut beside it.
         *
         * `issueDocument` is where the reference, the labels and the totals
         * freeze together (§M, Rule #5). A receipt issued some other way
         * would be the one document in the app whose numbering and frozen
         * words came from somewhere else.
         */
        const issued = issueDocument({
          draft: draftOf(created),
          currentStatus: created.status,
          context: {
            enabledPaymentMethodCount: (company.enabledPaymentMethods ?? []).length,
            usablePaymentMethodCount: usableMethodCount({
              currency: company.currency,
              enabled: company.enabledPaymentMethods ?? [],
              bankValues: company.bankFields ?? {},
            }),
            paymentIsRecorded: true,
            signatureRequired: company.signatureRequired === true,
          },
          profile,
          prefix: company.numberingPrefixes?.receipt ?? numberingPrefix(profile, 'receipt'),
          /*
           * PLUS ONE, because this receipt is not in `documents` yet.
           *
           * The builder counts after the draft has been loaded, so its own
           * row is already in the tally. Here the create has only just
           * resolved and the list in hand is the one from before it, which
           * made the first receipt of a business ask for sequence zero —
           * and `buildReference` refuses that rather than printing INV-0000.
           */
          sequence: sequenceFor(documents, 'receipt'),
          fromReservedBlock: false,
          deviceId: deviceId(),
          issuedAt: new Date().toISOString(),
        })
        await actions.issue(created.id, {
          reference: issued.reference,
          frozenLabels: issued.frozenLabels,
          totalMinor: issued.totals?.payable.minor ?? 0,
        })
        return created
      })
      /*
       * The DOCUMENT, not its builder: what was asked for is the PDF, and an
       * issued document has nothing left to edit (Rule #5).
       *
       * A receipt that began as a quotation carries the confirmation with it,
       * so the page can name all three — the offer, the bill it became, and
       * the evidence of the money. Two of those appeared without the owner
       * asking for them by name, which is exactly what §N says to say.
       */
      .then((created) =>
        navigate(documentPath(created.id), {
          replace: true,
          ...(fromQuotation === null
            ? {}
            : {
                state: {
                  fromQuotation: { quotationId: fromQuotation, invoiceId: invoice.id },
                },
              }),
        }),
      )
      .catch((cause: unknown) => {
        busy.current = false
        submission.current = null
        setProblem(
          format(strings.newReceipt.failed, {
            reason: cause instanceof Error ? cause.message : String(cause),
          }),
        )
      })
  }

  if (loading || company === null) return <NewDocumentSkeleton />
  // Being billed: the chooser is not for somebody who has already said which.
  if (openedForQuotation !== undefined && step === 'start' && problem === null) return <NewDocumentSkeleton />

  // Nothing here says what went wrong, and the list of what is owed does.
  if (step === 'start' && problem === null) {
    return (
      <div className="px-4 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <ReceiptStart
          /*
           * AN ACCEPTED QUOTATION IS MONEY OWED (§G, §N).
           *
           * The path was offered only when an unpaid INVOICE existed, so a
           * business whose customer had accepted a quote and was standing
           * there with cash met a dark pill reading "Nobody owes anything
           * right now" — which was false, and shut the only door to the one
           * act they wanted.
           */
          anyoneOwes={
            invoices.some((invoice) => invoice.outstanding.minor > 0) ||
            payableQuotations.length > 0
          }
          onOwed={() => {
            setMode('owed')
            setStep('owed')
          }}
          onCash={() => {
            setMode('cash')
            setStep('form')
          }}
          onClose={() => navigate(HOME)}
        />
      </div>
    )
  }

  if (step === 'owed' || step === 'start') {
    return (
      <div className="px-4 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <OwedPicker
          customers={customers}
          invoices={invoices}
          quotations={payableQuotations}
          onPickQuotation={payQuotation}
          {...(problem === null ? {} : { error: problem })}
          currency={company.currency}
          onPick={(id) => {
            setPayerId(id)
            // PATH A NEVER REACHES THE FORM. Which bill, then one page —
            // no items step, no design step, no review (§G, Rule #1).
            setInvoiceId('')
            setStep('invoice')
          }}
          onBack={() => (openedForQuotation === undefined ? setStep('start') : navigate(documentPath(openedForQuotation)))}
        />
      </div>
    )
  }

  if (step === 'invoice') {
    return (
      <div className="px-4 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <InvoicePicker
          payerName={payer?.name ?? ''}
          invoices={settleableInvoices(invoices, payerId, company.currency)}
          {...(receiptDateFormat === undefined ? {} : { dateFormat: receiptDateFormat })}
          onPick={(invoice) => {
            setInvoiceId(invoice.id)
            setStep('pay')
          }}
          onBack={() => setStep('owed')}
        />
      </div>
    )
  }

  /*
   * The skeleton, not a fall-through to the cash form.
   *
   * `payQuotation` sets the step before `documents` has caught up with the
   * invoice it just made, so for a render or two there is no bill to show.
   * Falling past this block would flash the wrong screen — a form asking who
   * paid, in the middle of a journey that answered that two taps ago.
   */
  if (step === 'pay' && chosenInvoice === undefined) return <NewDocumentSkeleton />

  if (step === 'pay' && chosenInvoice !== undefined) {
    return (
      <div className="px-4 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <PayInvoice
          payerName={payer?.name ?? ''}
          invoice={chosenInvoice}
          currency={company.currency}
          today={today}
          methods={availableMethods(company.enabledPaymentMethods, strings)}
          {...(signatureUrl === undefined ? {} : { signatureUrl })}
          {...(signProblem === null ? {} : { signatureError: signProblem })}
          {...(company.defaultSignatureAssetId == null
            ? {}
            : {
                onUseDefaultSignature: () =>
                  setSignatureAssetId(company.defaultSignatureAssetId ?? undefined),
              })}
          onDrawSignature={(drawn) => {
            // Stored first, then referenced. A draft pointing at an asset the
            // repository never accepted would print a blank signature and
            // claim to be signed (§P).
            void actions
              .storeAsset('signature', drawn.dataUrl)
              .then((asset) => {
                setSignProblem(null)
                setSignatureAssetId(asset.id)
              })
              .catch((cause: unknown) => {
                setSignProblem(
                  format(strings.signature.failed, {
                    reason: cause instanceof Error ? cause.message : String(cause),
                  }),
                )
              })
          }}
          renderPreview={(live) => (
            <PayInvoicePreview
              invoice={chosenInvoice}
              state={live}
              customer={payer}
              today={today}
              {...(signatureAssetId === undefined ? {} : { signatureAssetId })}
            />
          )}
          onRecord={payAndIssue}
          onBack={() => setStep('invoice')}
          {...(problem === null ? {} : { error: problem })}
        />
      </div>
    )
  }

  return (
    <div className="px-4 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
      <NewReceiptSheet
        mode={mode}
        {...(mode === 'owed' ? { payerId } : {})}
        onRecordByName={(input) => {
          if (busy.current) return
          busy.current = true
          setProblem(null)
          submission.current ??= `sub:${deviceId()}:${Date.now()}`

          /*
           * A NAME BECOMES A CUSTOMER, as a consequence of being paid.
           *
           * Matched case-insensitively against the book first, so paying
           * "ade stores" twice does not leave two of them; created only when
           * nobody matches. Never a toll before the money can be recorded —
           * which is what "never force creating a contact first" means (§G).
           */
          const existing = inTheBook(customers).find(
            (row) => row.name.trim().toLowerCase() === input.name.toLowerCase(),
          )
          void (existing !== undefined
            ? Promise.resolve(existing)
            : actions.addCustomer({ kind: 'person', name: input.name, labels: [] })
          )
            .then((customer) =>
              recordAndDraw({
                customerId: customer.id,
                amount: input.amount,
                paidAt: input.paidAt,
                method: input.method,
                ...(input.reference === undefined ? {} : { reference: input.reference }),
              }),
            )
            .catch((cause: unknown) => {
              busy.current = false
              submission.current = null
              setProblem(
                format(strings.newReceipt.failed, {
                  reason: cause instanceof Error ? cause.message : String(cause),
                }),
              )
            })
        }}
        currency={company.currency}
        today={today}
        customers={customers}
        invoices={invoices}
        methods={availableMethods(company.enabledPaymentMethods, strings)}
        onClose={() => setStep('start')}
        {...(problem === null ? {} : { error: problem })}
        onRecord={(input) => {
          if (busy.current) return
          busy.current = true
          recordAndDraw(input)
        }}
      />
    </div>
  )
}


/** How long a pause in typing is before the draft is written. */
const AUTOSAVE_MS = 600

/**
 * The receipt Path A is about to issue, drawn as it will print (§H, Rule #5).
 *
 * THE SAME COMPOSITION AS THE PRINTED PAGE — `composableOf`, `composeDocument`
 * and `DocumentPage`, exactly as Review and the PDF use them. A second
 * renderer here could disagree with the thing actually shared, which is the
 * whole class of bug §H's "one piece of state" clause exists to prevent.
 *
 * AND THE SAME ARITHMETIC as the record that gets written: `frozenPicture` is
 * called once here and once in `receiptRecordFor`, from the same three inputs.
 * Two copies of that sum would eventually disagree, and the disagreement would
 * be somebody signing under a balance the printed receipt contradicts.
 */
function PayInvoicePreview({
  invoice,
  state,
  customer,
  today,
  signatureAssetId,
}: {
  invoice: SettleableInvoice
  state: { amountMinor: number; paidAt: string; method: string }
  customer: Customer | undefined
  today: string
  signatureAssetId?: string
}) {
  const { profile, strings } = useCompany()
  const { company, assets, documents } = useAppData()
  // On the paper the bill was on, where that is a letterhead.
  const design = useMemo(() => ({ ...designOf(undefined, company), ...paperOf(documents.find(({ id }) => id === invoice.id)) }), [company, documents, invoice.id])

  const picture = frozenPicture({
    invoiceTotal: invoice.total,
    outstandingBefore: invoice.outstanding,
    paidMinor: state.amountMinor,
  })

  const composable = composableOf({
    draft: {
      type: 'receipt',
      currency: invoice.outstanding.currency,
      // The INVOICE's goods, which is what the issued receipt will carry.
      lineItems: invoice.lineItems,
      issueDate: state.paidAt,
      linkedInvoiceId: invoice.id,
      ...picture,
      ...(customer === undefined ? {} : { customerId: customer.id }),
      ...(signatureAssetId === undefined ? {} : { signatureAssetId }),
    },
    design,
    company,
    customer,
    profile,
    reference: null,
    /*
     * THE NUMBER THIS RECEIPT WILL GET (§M).
     *
     * The sixth surface. This preview is the one thing somebody looks at
     * before pressing "Record payment", and it printed `REC-…` while the
     * bill it settles — two lines above, on the same screen — named itself
     * `INV-0005-0P`. One page, two conventions.
     */
    suggestedReference: offeredReference(
      { documents, prefixes: company?.numberingPrefixes, profile, deviceId: deviceId() },
      'receipt',
    ),
    status: 'draft',
    frozenLabels: null,
    today,
    againstReference: invoice.reference,
    payment: {
      amount: money(invoice.outstanding.currency, state.amountMinor),
      at: state.paidAt,
      method: state.method,
    },
  })

  return (
    <LivePreview
      document={composable}
      templateId={design.templateId}
      composeOptions={composeOptionsOf({ company, design, strings, assets })}
      brandColour={design.brandColour}
    />
  )
}

function NewDocumentSkeleton() {
  const { strings } = useCompany()
  return (
    <div className="px-4 py-6">
      <SkeletonList rows={4} label={strings.common.loading} />
    </div>
  )
}

/** A draft is opened as it is in the account: what is typed on an old copy of one would be saved over the new. */
export function BuilderScreen(props: { now?: () => string }) {
  const { id } = useParams<{ id: string }>()
  const { strings } = useCompany()
  return useStillReading(id ?? '') ? <SkeletonList rows={4} label={strings.common.loading} /> : <Builder {...props} />
}

function Builder({ now = () => new Date().toISOString() }: { now?: () => string }) {
  const { id } = useParams<{ id: string }>()
  const location = useLocation()
  const justCreated = (location.state as { created?: boolean } | null)?.created === true
  /*
   * A NAME SOMEBODY SAID THAT THE BOOK DOES NOT HOLD (§N, §G step 1).
   *
   * `NewDocumentScreen` matched what was heard against the customers and
   * found nobody; rather than drop it — which is what happened until now,
   * leaving somebody to retype a name the app had already understood — it
   * rides here and the picker opens holding it.
   */
  const heardCustomerName = (location.state as { heardCustomerName?: string } | null)
    ?.heardCustomerName
  const { profile, strings } = useCompany()
  const { company, customers, documents, payments, creditNotes, assets, requests, orders, loading, actions, missing } =
    useAppData()
  const navigate = useNavigate()

  /*
   * §G's payment detour, with the way back attached.
   *
   * The builder used to navigate to the panel and leave the person there —
   * no statement of why they had moved and no route home but the system back
   * gesture, which mid-task is the one thing people will not risk. The draft
   * is already autosaved before this fires (§G), so carrying the route is the
   * whole of what the return band needs.
   */
  const goToPaymentSettings = () => {
    errand.current = true
    navigate(settingsPath('payment'), {
      state: { returnTo: location.pathname, errand: 'payment' },
    })
  }

  const record = documents.find((document) => document.id === id)
  /** The issued quotation this draft will take the place of (Rule #5). */
  const newVersionOf =
    record?.type === 'quotation'
      ? (documents.find((row) => row.id === record.supersedesId)?.issuedReference ?? undefined)
      : undefined

  /** One this is to take the place of and which still stands: issuing both would ask twice. A bill for the rest is no such thing. */
  const standing = record?.billsBalanceOfId === undefined ? documents.find((row) => row.id === record?.supersedesId && mustCancelFirst(row)) : undefined

  const [state, setState] = useState<BuilderState | null>(null)
  // The four design choices, together — they are stored together, they are
  // seeded together, and they freeze together at issue (§H, Rule #5).
  const [design, setDesign] = useState<Design>(() => designOf(undefined, null))
  const [issueProblem, setIssueProblem] = useState<string | null>(null)
  /** One just like it that is here already, asked about before this is issued as well. */
  const [twin, setTwin] = useState<DocumentRecord | null>(null)
  const twinWanted = useRef(false)
  const [signing, setSigning] = useState(false)
  const [signProblem, setSignProblem] = useState<string | null>(null)

  // Seeded once from the stored record; after that the screen owns the draft
  // and the record follows it, not the other way round.
  useEffect(() => {
    if (state !== null || record === undefined) return
    setState({
      /*
       * THE STEP SOMEBODY LEFT ON, if they went to the saved items and came
       * back. That trip leaves this screen entirely — the catalogue is a
       * Settings route — and remounting at zero returned them to Details
       * from Items, past two steps they had already done.
       */
      step: clampStep(takeStep(record.id), stepKeysFor(draftOf(record)).length),
      draft: draftOf(record),
      dirty: false,
    })
    // The design the document was SAVED with, not a fresh default — closing
    // this screen used to throw the choice away, so reopening a document
    // showed somebody else's design back to them.
    setDesign(designOf(record, company))
  }, [state, record, company])

  /**
   * A design change is a change to the document, so it marks the draft dirty.
   *
   * Without that, `commit` returns early on an otherwise-untouched draft and
   * the choice is never written — which is how all four of these managed to
   * be collected, previewed and then silently discarded.
   */
  const changeDesign = useCallback((patch: Partial<Design>) => {
    setDesign((current) => ({ ...current, ...patch }))
    setState((latest) => (latest === null ? latest : edit(latest, {})))
  }, [])

  /**
   * The latest draft, for the unmount commit below.
   *
   * A ref rather than a dependency, because the cleanup must see what was on
   * screen at the moment the screen went away — and an effect that re-runs on
   * every keystroke to keep a dependency fresh would commit on every keystroke.
   */
  const latest = useRef<BuilderState | null>(null)

  const commit = useCallback(
    async (current: BuilderState) => {
      if (id === undefined || !current.dirty) return
      const { draft } = current
      // Everything the draft holds, not a chosen subset. A field the builder
      // collects and the commit drops is typed, believed and then lost —
      // which is what happened to the delivery address, the driver, the
      // dispatch date and the signature until this line was widened.
      await actions.updateDraft(id, {
        currency: draft.currency,
        lineItems: draft.lineItems,
        ...(draft.customerId === undefined ? {} : { customerId: draft.customerId }),
        ...(draft.issueDate === undefined ? {} : { issueDate: draft.issueDate }),
        ...(draft.dueDate === undefined ? {} : { dueDate: draft.dueDate }),
        ...(draft.validUntil === undefined ? {} : { validUntil: draft.validUntil }),
        ...(draft.signatureAssetId === undefined
          ? {}
          : { signatureAssetId: draft.signatureAssetId }),
        ...(draft.invoiceTotalMinor === undefined
          ? {}
          : { invoiceTotalMinor: draft.invoiceTotalMinor }),
        ...(draft.paidBeforeMinor === undefined ? {} : { paidBeforeMinor: draft.paidBeforeMinor }),
        ...(draft.deliveryAddress === undefined ? {} : { deliveryAddress: draft.deliveryAddress }),
        ...(draft.driverName === undefined ? {} : { driverName: draft.driverName }),
        ...(draft.vehicleNumber === undefined ? {} : { vehicleNumber: draft.vehicleNumber }),
        ...(draft.dispatchDate === undefined ? {} : { dispatchDate: draft.dispatchDate }),
        ...(draft.expectedDate === undefined ? {} : { expectedDate: draft.expectedDate }),
        /*
         * §G'S PENCIL, WHICH THIS LINE WAS LOSING.
         *
         * The comment above says "everything the draft holds, not a chosen
         * subset", and the subset had grown back: somebody typed their own
         * number, pressed Enter, watched the card change — and pressing
         * Back threw it away, because the commit never carried it. Found on
         * the phone, with every jsdom test green, because those tests type
         * and then walk STRAIGHT to Save without ever leaving the screen.
         *
         * Unconditional, unlike the lines above it, because CLEARING has to
         * travel too. A conditional spread would skip the field when the
         * owner emptied it, leaving the old number in the record while the
         * card showed the generated one — the same defect wearing the
         * opposite sign.
         */
        referenceOverride: draft.referenceOverride,
        terms: draft.terms,
        /*
         * The same rule, and for the same reason: a list this document once
         * had and no longer has must be able to go back to "whatever the
         * business has", which a conditional spread cannot say.
         */
        paymentLinks: draft.paymentLinks,
        // The design travels with the document (§H). Four scalars, so the
        // saved record can draw itself without this screen being open.
        templateId: design.templateId,
        showLogo: design.showLogo,
        brandColour: design.brandColour,
        discountRatePpm: percentToPpm(design.discountPercent),
      })
      // Only now — a commit that threw must not print "Saved" (§C).
      // And only for what was written: a change made meanwhile is still unsaved.
      setState((latest) =>
        latest === null || latest.draft !== draft ? latest : committed(latest, now()),
      )
    },
    [id, actions, now, design],
  )

  /*
   * WHATEVER IS ON SCREEN IS SAVED WHEN THE SCREEN GOES AWAY (§G, Rule #1).
   *
   * Autosave fired on STEP CHANGE and nowhere else, so every route out of the
   * builder that is not the step bar threw away everything since the last
   * one — and the Items step has a catalogue link in its own header, one tap
   * from the rows it discards.
   *
   * Found by walking it: a photograph attached to a line, visible on the row,
   * gone from the printed page after a trip to Saved items and back. Nothing
   * failed and nothing said so; the draft was simply re-seeded from a record
   * that had never been written to. It was never about photographs — any item
   * edit, any typed address, went the same way.
   *
   * Refs rather than dependencies on purpose. The cleanup has to see what was
   * on screen at the MOMENT the screen went away, and an effect that re-ran to
   * keep a dependency fresh would commit on every keystroke.
   */
  const committer = useRef(commit)
  latest.current = state
  committer.current = commit

  /** Coming back, from the saved items or the payment settings. */
  const errand = useRef(false)
  const touched = useRef(false)
  if (state?.dirty === true) touched.current = true
  const here = useRef(false)
  const discard = useRef(actions.discardDraft)
  discard.current = actions.discardDraft

  useEffect(() => {
    here.current = true
    return () => {
      here.current = false
      const leaving = latest.current
      if (leaving === null) return
      /*
       * OPENED, LOOKED AT, LEFT. "+ New" writes the draft before a word is
       * typed, so changing your mind left an empty numbered draft in the list
       * every time. Asked a moment later, because StrictMode unmounts and
       * comes straight back.
       */
      const empty = leaving.draft.lineItems.length === 0 && leaving.draft.customerId === undefined
      if (justCreated && empty && !touched.current && !errand.current && id !== undefined) {
        setTimeout(() => {
          if (!here.current) void discard.current(id).catch(() => undefined)
        }, 0)
        return
      }
      // `commit` returns early on a clean draft, so this costs nothing on the
      // way out of a document nobody touched.
      void committer.current(leaving)
    }
    // The document this screen opened with; a new one is a new screen.
  }, [])

  /*
   * AND WHILE IT STAYS OPEN. Leaving the screen saved it and closing the tab
   * did not, so ten items typed on one step were gone after a reload, under a
   * heading that said "Draft saved automatically". A short pause writes it,
   * and so does the page being hidden, which on a phone is often the last
   * thing it is ever told.
   */
  const issuing = useRef(false)
  /** The customer on a letterhead is being put in the book. */
  const settling = useRef(false)
  const finish = useRef<() => void>(() => undefined)
  useEffect(() => {
    if (state === null || !state.dirty || issuing.current) return
    const write = () => {
      // Refused or full: it stays unsaved on screen, and the next change retries.
      if (!issuing.current) void committer.current(state).catch(() => undefined)
    }
    const hidden = () => {
      if (document.visibilityState === 'hidden') write()
    }
    const timer = setTimeout(write, AUTOSAVE_MS)
    document.addEventListener('visibilitychange', hidden)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', hidden)
    }
  }, [state])

  // One answer for the band on Review, for Save, and for the draft's own page.
  const context = useMemo(
    () =>
      issueContextOf(
        company,
        state?.draft,
        payments,
        record === undefined || state === null ? undefined : { documents, record, lines: state.draft.lineItems },
      ),
    [company, state, payments, documents, record],
  )
  const problems = useMemo(
    () => (state === null ? [] : validateForIssue(missing.includes('customers') ? state.draft : asLettered(state.draft, design.templateId, customers), context)),
    [state, context, design.templateId, customers, missing],
  )

  const customer = customers.find((row) => row.id === state?.draft.customerId)

  /** The draft's own mark, and the one Settings saved — both resolved by id. */
  const assetUrl = (id: string | undefined): string | undefined =>
    id === undefined ? undefined : assets.find((asset) => asset.id === id)?.dataUrl
  const signatureUrl = assetUrl(state?.draft.signatureAssetId)

  /*
   * The line photos, by id — resolved ONCE for the whole step (§G step 2).
   *
   * Every asset is a `data:` URL held in memory, so a lookup per row per
   * render would be a linear scan over every logo, signature and delivery
   * photo the business owns, on a list that can be long.
   */
  const photoUrls = useMemo(
    () => Object.fromEntries(assets.map((asset) => [asset.id, asset.dataUrl])),
    [assets],
  )
  const defaultSignatureId = company?.defaultSignatureAssetId ?? undefined

  /** One place the mark reaches the draft, whether drawn now or saved before. */
  const signWith = (assetId: string) => {
    setSigning(false)
    setState((current) => (current === null ? current : edit(current, { signatureAssetId: assetId })))
  }

  // The balance chip on the customer card reads the same figures the contact
  // page does, so the two can never disagree.
  const invoices = useMemo(() => billedInvoices(documents), [documents])

  // VAT / GST / Sales tax / TVA — the label comes from the region, the rate
  // from the company. §D: the word moves with the country, never the number.
  const taxLabel = useMemo(() => {
    try {
      return regionProfile(company?.localeRegion ?? '').taxLabel
    } catch {
      return strings.settings.tax
    }
  }, [company, strings])

  // All three derived through the shared composition (§H, Rule #5): the
  // saved-document screen draws the same page from the same functions, so the
  // preview and the print cannot disagree about a discount or a label.

  /** The payment a receipt is evidence of, for the method it was paid by. */
  const receiptPayment = useMemo(
    () => payments.find((payment) => payment.id === state?.draft.paymentId),
    [payments, state],
  )

  /*
   * THE RATES THIS SALE WAS COMPUTED AT, in one place.
   *
   * A discount knocked off at the counter and the rate in force today are
   * facts about this sale, and the save path's own comment names what
   * recomputing them costs: "one sale ended up with three totals — the page,
   * the record and the bill all asking a different question of the same
   * goods." The preview below now asks the same question as the bill, so it
   * asks it with the same numbers rather than a second copy of them.
   */
  const saleRates = useMemo(
    () => ({
      ...(design.discountPercent === 0
        ? {}
        : { discountRate: percentToPpm(design.discountPercent) }),
      ...((state?.draft.taxRatePpm ?? company?.taxRatePpm) === undefined
        ? {}
        : { taxRate: (state?.draft.taxRatePpm ?? company?.taxRatePpm) as number }),
    }),
    [design, state, company],
  )

  /*
   * WHAT THE BILL WILL SAY, said on the page that previews it.
   *
   * A short-paid cash sale prints "Invoice total" over the goods and
   * "Balance remaining" under the payment — once it is SAVED, because both
   * figures are frozen onto the record then (Rule #5) and the composer reads
   * them off it. Before that the preview had neither, so its totals row fell
   * back to the receipt's own word: "Received ₦100,000.00", directly under a
   * headline reading RECEIVED ₦60,000.00. Two rows, one word, and the bigger
   * figure was money that had not arrived.
   *
   * Found by walking Path B (§Q Phase 7). The figures are not new knowledge —
   * `cashSaleSplit` works them out from the draft alone, which is how the
   * step before this one already prints "₦40,000.00 still owed". The invoice
   * REFERENCE is the one thing that genuinely does not exist yet, and the
   * composer omits that row rather than printing a blank one.
   *
   * Conditioned exactly as the save is, so the preview cannot promise a bill
   * that is never made: a receipt, not already against an invoice, with goods
   * on it, a customer to bill, and less money than the sale came to.
   */
  const billPreview = useMemo(() => {
    const draft = state?.draft
    if (draft === undefined || draft.type !== 'receipt') return null
    if (draft.linkedInvoiceId !== undefined) return null
    if (draft.customerId === undefined || draft.lineItems.length === 0) return null
    if (draft.paidAmountMinor === undefined) return null
    const total = saleTotal(draft.currency, draft.lineItems, saleRates)
    const split = cashSaleSplit({ total, paidMinor: draft.paidAmountMinor })
    return split.paidInFull
      ? null
      : { invoiceTotalMinor: total.minor, balanceAfterMinor: split.balance.minor }
  }, [state, saleRates])

  const composable = useMemo<ComposableDocument>(
    () =>
      composableOf({
        draft:
          state === null
            ? { type: 'invoice', currency: 'NGN', lineItems: [] }
            : billPreview === null
              ? state.draft
              : { ...state.draft, ...billPreview },
        design,
        company,
        customer,
        profile,
        reference: record?.issuedReference ?? null,
        /*
         * The number it would get, so nobody has to issue a document to find
         * out what it will be called. Computed from what is ALREADY issued,
         * so it steps over a voided one rather than into it (§M).
         */
        ...(state === null
          ? {}
          : {
              suggestedReference: offeredReference(
                {
                  documents,
                  prefixes: company?.numberingPrefixes,
                  profile,
                  deviceId: deviceId(),
                },
                state.draft.type,
              ),
            }),
        status: record?.status ?? 'draft',
        frozenLabels: record?.frozenLabels ?? null,
        serials: state === null || record === undefined ? undefined : serialsOf(documents, record, state.draft.lineItems),
        stillToFollow:
          state?.draft.type !== 'waybill' || record === undefined ? undefined : asFollowing(leftAfter(documents, record, state.draft.lineItems)),
        // `now()` is an INSTANT; an issue date is a DAY.
        today: localDay(now()),
        /*
         * WHAT THE RECEIPT IS EVIDENCE OF, so Review shows what will print.
         *
         * Nothing supplied this, so the headline fell back to the sum of the
         * lines: a ₦40,000 payment against a ₦100,000 sale previewed as
         * "RECEIVED ₦100,000" and only became right after saving. Review is
         * the last look before issuing — a figure that changes on the way to
         * the paper is the one thing it must not show.
         */
        ...(state?.draft.type === 'receipt' && state.draft.paidAmountMinor !== undefined
          ? {
              payment: {
                amount: money(state.draft.currency, state.draft.paidAmountMinor),
                at: state.draft.issueDate ?? localDay(now()),
                ...(receiptPayment?.method === undefined
                  ? {}
                  : { method: receiptPayment.method }),
              },
            }
          : {}),
      }),
    [
      state,
      record,
      customer,
      company,
      design,
      profile,
      now,
      receiptPayment,
      billPreview,
      documents,
    ],
  )

  const composeOptions = useMemo(
    () =>
      composeOptionsOf({
        company,
        design,
        strings,
        assets,
      }),
    [company, design, strings, assets, state?.draft.paymentLinks],
  )

  if (loading) return <SkeletonList rows={4} label={strings.common.loading} />
  if (record === undefined || id === undefined) return <NotHere to={HOME} />
  if (state === null) return <SkeletonList rows={4} label={strings.common.loading} />
  if (record.type === 'receipt' && (missing.includes('payments') || missing.includes('creditNotes'))) return <Unavailable parts={['payments', 'creditNotes']} />

  const close = () => {
    /*
     * REPLACE, NOT PUSH — and this was a trap.
     *
     * Leaving the builder pushed the saved document ON TOP of it, so the
     * builder stayed on the stack behind the thing you had just left it for:
     *
     *     Home → /edit/x → (✕) → /doc/x → (Back) → /edit/x → (✕) → /doc/x …
     *
     * Back and forth between the two, for ever, with Home buried underneath
     * and unreachable by the one control that should reach it. An owner who
     * had not finished editing could not get out.
     *
     * The builder is a STEP on the way to the document, not a place to return
     * to: you left it, so it leaves the history with you. Back from the
     * document then goes where the builder was opened from, which is what
     * anybody pressing it means.
     *
     * Pending edits still flush on exit (§G), and the page leaves either way.
     */
    void commit(state).finally(() => navigate(documentPath(id), { replace: true }))
  }

  /*
   * THE RATES THIS DOCUMENT IS COMPUTED AT.
   *
   * The document's own override where it has one, the company default
   * otherwise — one place deciding it, so the figure on the Totals step, the
   * figure on the printed page and the figure frozen at issue are the same
   * number by construction rather than by three call sites agreeing.
   *
   * Settings remains the only place the DEFAULT changes; this is a value for
   * this document, and it never writes back to the company.
   */
  const effectiveTaxPpm = state.draft.taxRatePpm ?? company?.taxRatePpm
  const effectiveWhtPpm =
    state.draft.type === 'invoice' ? (state.draft.whtRatePpm ?? company?.whtRatePpm) : undefined

  /**
   * A cash sale that was short paid becomes a bill as well (§G, §K, §V).
   *
   * THE DEBT HAS TO EXIST SOMEWHERE. ₦100,000 of goods, ₦40,000 handed over,
   * and without this the ₦60,000 still owed appears in no balance, no
   * Outstanding, no ageing report and nothing to chase — real in the yard,
   * invisible in the ledger. So the app bills the FULL sale, allocates the
   * payment against it, and the remainder becomes an ordinary debt.
   *
   * The payment already exists: Path B writes it before this screen opens. If
   * the figure on the Items step differs from what was first typed, the
   * original is REVERSED and a replacement recorded allocated to the new
   * invoice — the ledger is append-only (§K), so nothing is edited in place.
   *
   * Every key is derived from this receipt, so saving twice lands on the same
   * invoice, the same reversal and the same replacement rather than billing
   * the customer again (§M).
   */
  const billTheRemainder = async (): Promise<
    { invoice: DocumentRecord; split: ReturnType<typeof cashSaleSplit> } | null
  > => {
    if (state.draft.type !== 'receipt') return null
    if (state.draft.linkedInvoiceId !== undefined) return null
    if (id === undefined || company === null) return null

    /*
     * THE RATES THE STEP SHOWED, not the company's defaults read again.
     *
     * A discount knocked off at the counter and the rate in force that day
     * are facts about THIS sale. Recomputing from Settings here is how one
     * sale ended up with three totals — the page, the record and the bill all
     * asking a different question of the same goods.
     */
    const rates = saleRates
    const total = saleTotal(state.draft.currency, state.draft.lineItems, rates)
    const paidMinor = state.draft.paidAmountMinor ?? total.minor
    const split = cashSaleSplit({ total, paidMinor })
    // Paid in full is the common case and costs nothing extra (§G).
    if (split.paidInFull || state.draft.lineItems.length === 0) return null
    if (state.draft.customerId === undefined) return null

    const billed = invoiceForCashSale({
      receipt: state.draft,
      receiptId: id,
      today: todayIso(),
      rates,
    })

    /*
     * Named fields rather than a spread of the draft.
     *
     * A draft carries builder-only shapes a record has no column for, and
     * `exactOptionalPropertyTypes` refuses the spread — which is the type
     * system catching the same class of bug the conditional-spread rule
     * elsewhere exists for: a field arriving that nothing downstream reads.
     */
    const invoice = await actions.createDraftWithKey(
      {
        type: 'invoice',
        status: 'draft',
        currency: billed.invoice.currency,
        customerId: state.draft.customerId,
        lineItems: billed.invoice.lineItems,
        issueDate: billed.invoice.issueDate ?? todayIso(),
        dueDate: billed.invoice.dueDate ?? todayIso(),
        totalMinor: total.minor,
        /*
         * THE RATES IT WAS COMPUTED AT, stored rather than left to fall back
         * (Rule #5, §K).
         *
         * Without them the page reads whatever Settings says on the day it is
         * re-rendered, so this bill printed ₦107,500 while the ledger and the
         * receipt that names it both said ₦100,000 — one sale, three figures.
         */
        ...(effectiveTaxPpm === undefined ? {} : { taxRatePpm: effectiveTaxPpm }),
        ...(design.discountPercent === 0
          ? {}
          : { discountRatePpm: percentToPpm(design.discountPercent) }),
      },
      billed.idempotencyKey,
    )
    const invoiceIssued = issueDocument({
      draft: billed.invoice,
      currentStatus: 'draft',
      /*
       * THE PAYMENT-METHOD GATE DOES NOT APPLY TO THIS ONE (§J, §K).
       *
       * §J refuses to issue an invoice a customer has no way to pay, which is
       * right for a bill you are about to send somebody. This is not that. It
       * is the record of a debt from a sale that already happened, part of it
       * already settled in cash by a customer who was standing there — and
       * blocking it would mean a business that has not filled in its bank
       * details silently loses the remainder instead of being told.
       *
       * Losing the debt is the failure this whole path exists to prevent, so
       * the bookkeeping record is allowed through. The owner is still nudged
       * to set payment up everywhere §J already nudges them.
       */
      context: {
        enabledPaymentMethodCount: 1,
        usablePaymentMethodCount: 1,
        paymentIsRecorded: false,
        signatureRequired: false,
      },
      profile,
      prefix: company.numberingPrefixes?.invoice ?? numberingPrefix(profile, 'invoice'),
      // Plus one: the bill this screen just made is not in `documents` yet.
      sequence: sequenceFor(documents, 'invoice'),
      fromReservedBlock: false,
      deviceId: deviceId(),
      issuedAt: new Date().toISOString(),
      // The same rates again: a total frozen at issue that disagrees with the
      // record it was created from is the three-figure bug with extra steps.
      ...(rates.discountRate === undefined ? {} : { discountRate: rates.discountRate }),
      ...(rates.taxRate === undefined ? {} : { taxRate: rates.taxRate }),
    })
    await actions.issue(invoice.id, {
      reference: invoiceIssued.reference,
      frozenLabels: invoiceIssued.frozenLabels,
      totalMinor: invoiceIssued.totals?.payable.minor ?? total.minor,
    })

    /*
     * THE MONEY MOVES ONTO THE BILL.
     *
     * Reverse and replace rather than edit: §K's ledger is append-only, and a
     * payment whose amount changed under it is exactly the shape that makes a
     * balance impossible to explain afterwards.
     */
    const existing = payments.find((payment) => payment.id === state.draft.paymentId)
    if (existing !== undefined) {
      /*
       * Built through `recordPayment`, not by hand.
       *
       * It is where §K's cap lives: paying more than an invoice owes is
       * customer credit, never a larger allocation. A hand-built allocation
       * here would be a second place that rule has to be remembered.
       *
       * The local id is a handle the repository replaces; it re-stamps the
       * allocations with the real one on the way in.
       */
      const replacement = recordPaymentCommand({
        id: cashSalePaymentKeyFor(id),
        customerId: existing.customerId,
        amount: split.paid,
        paidAt: existing.paidAt,
        method: existing.method,
        ...(existing.reference === undefined ? {} : { reference: existing.reference }),
        source: existing.source,
        invoiceId: invoice.id,
        invoiceTotal: total,
        existingPayments: [],
      })
      const { id: _handle, ...withoutId } = replacement
      const recorded = await actions.movePayment(existing, withoutId, cashSalePaymentKeyFor(id), format(strings.payments.movedToBill, { reference: invoiceIssued.reference }))
      /*
       * THE RECEIPT NOW SETTLES A BILL, so it prints the same picture Path A
       * does: the goods, the invoice total, what was paid, what is left.
       */
      await actions.updateDraft(id, {
        paymentId: recorded.id,
        linkedInvoiceId: invoice.id,
        invoiceTotalMinor: total.minor,
        paidBeforeMinor: 0,
        balanceAfterMinor: split.balance.minor,
      })
    }

    return { invoice, split }
  }

  // Its order, when it answers one: what may go out, and what stays behind.
  const following = state.draft.type === 'waybill' ? leftAfter(documents, record, state.draft.lineItems) : null
  const against: AgainstOrder | undefined =
    following === null
      ? undefined
      : { reference: orderOf(documents, record)?.issuedReference ?? '', going: context.goingOut ?? new Map(), left: following }

  const save = () => {
    if (settling.current) return
    const found = missing.includes('customers') ? null : fromLetter(state.draft, design.templateId, customers)
    if (found === null) return finishSaving()
    settling.current = true
    // Who the letter names is who it is for: nobody is sent back to say it again.
    const settle = async (): Promise<Partial<DocumentDraft>> => {
      if (found.keepAddress !== undefined) await actions.updateCustomer(found.keepAddress.id, { address: found.keepAddress.address })
      const customerId = found.customerId ?? (found.add === undefined ? undefined : (await actions.addCustomer({ kind: 'company', labels: [], ...found.add })).id)
      return { ...(customerId === undefined ? {} : { customerId }), ...(found.deliveryAddress === undefined ? {} : { deliveryAddress: found.deliveryAddress }) }
    }
    void settle()
      .then((patch) => {
        settling.current = false
        // Drawn before it is saved, so that what is saved is what has them on it.
        flushSync(() => setState((latest) => (latest === null || Object.keys(patch).length === 0 ? latest : edit(latest, patch))))
        finish.current()
      })
      .catch((cause: unknown) => {
        settling.current = false
        setIssueProblem(format(strings.builder.couldNotIssue, { reason: String(cause) }))
      })
  }

  const enquiry = requestBehind(id ?? '', requests)
  const finishSaving = () => {
    // Refused where it can be put right: each line says how many are left.
    const tooMuch = problems.find((one) => one.field === 'over_delivered' || one.field === 'not_ordered')
    if (tooMuch !== undefined) {
      setIssueProblem(strings.problems[tooMuch.field] ?? tooMuch.field)
      setState(goToStep(state, tooMuch.step))
      return
    }
    /*
     * SAVE ALWAYS SAVES, and always ends on the document (§G: "draft saving is
     * always allowed").
     *
     * With something missing this refused, and moved somebody back to the
     * first step under a note about a band that was not on it. A document made
     * from a request always has something missing, so its Save never once
     * looked like saving. What is missing is said on the document instead,
     * each with the way to it.
     */
    if (problems.length > 0) {
      // Saved by name, so it is kept even with nothing on it yet.
      errand.current = true
      void commit(state)
        .then(() => navigate(documentPath(id), { replace: true, state: { keptAsDraft: true } }))
        .catch((cause: unknown) =>
          setIssueProblem(format(strings.builder.couldNotIssue, { reason: String(cause) })),
        )
      return
    }

    const same = twinWanted.current ? undefined : sameDocument({ ...record, ...state.draft }, documents.filter((each) => enquiry === undefined || (requestBehind(each.id, requests) ?? enquiry).id === enquiry.id))
    if (same !== undefined) return setTwin(same)

    let issued
    try {
      issued = issueDocument({
        draft: state.draft,
        currentStatus: record.status,
        context,
        profile,
        prefix:
          company?.numberingPrefixes?.[state.draft.type] ??
          numberingPrefix(profile, state.draft.type),
        // §M: a server-reserved block where available; offline, a device tag.
        sequence: sequenceFor(documents, state.draft.type),
        fromReservedBlock: false,
        deviceId: deviceId(),
        /*
         * §G's pencil, consumed here. Absent means the generated sequence,
         * which is what almost every document uses. A collision is refused by
         * §M's unique (company_id, type, issued_reference) and surfaces
         * through the catch below as an actionable per-record error.
         */
        ...(state.draft.referenceOverride === undefined
          ? {}
          : { referenceOverride: state.draft.referenceOverride }),
        issuedAt: now(),
        ...(design.discountPercent === 0
          ? {}
          : { discountRate: percentToPpm(design.discountPercent) }),
        ...(effectiveTaxPpm === undefined ? {} : { taxRate: effectiveTaxPpm }),
        ...(effectiveWhtPpm === undefined ? {} : { whtRate: effectiveWhtPpm }),
      })
    } catch (cause) {
      // §M: a failed operation carries an actionable per-record error. The
      // draft is untouched, so nothing the owner typed is lost.
      setIssueProblem(
        cause instanceof IssueError
          ? format(strings.builder.couldNotIssue, { reason: cause.message })
          : format(strings.builder.couldNotIssue, { reason: String(cause) }),
      )
      return
    }

    setIssueProblem(null)
    // From here the document is on its way to being frozen (Rule #5).
    issuing.current = true
    void commit(state)
      /*
       * THE BILL FIRST, then the receipt (§V).
       *
       * A short-paid cash sale needs somewhere for the remainder to live, and
       * the receipt has to be able to name it — so the invoice exists, is
       * issued and carries the payment before the receipt freezes. Resolves
       * to `null` on every other document, which is almost all of them.
       */
      .then(() => billTheRemainder())
      .then((billed) =>
        actions.issue(id, {
          reference: issued.reference,
          frozenLabels: issued.frozenLabels,
          totalMinor: issued.totals?.payable.minor ?? 0,
          // What the paper says is still to come, fixed with the rest of it.
          ...(following === null ? {} : { stillToFollow: asFollowing(following) ?? [] }),
          /*
           * THE RATE FREEZES WITH THEM (Rule #5).
           *
           * Reference, totals and labels freeze at issue, and the rate is the
           * EXPLANATION of the total — so leaving it on the company alone
           * meant an invoice issued last year re-printed this year's
           * percentage beside a figure frozen at the old one. Whatever this
           * document was actually computed at is what it keeps.
           */
          ...(effectiveTaxPpm === undefined ? {} : { taxRatePpm: effectiveTaxPpm }),
          ...(effectiveWhtPpm === undefined ? {} : { whtRatePpm: effectiveWhtPpm }),
        }).then(() => billed),
      )
      /*
       * Replace for the same reason as `close`: an issued document must not
       * leave its own builder sitting behind it on the stack, where Back
       * would return somebody to editing a document that Rule #5 has already
       * frozen.
       *
       * The confirmation rides along in route state, so the document that
       * opens can name the OTHER one it just produced — a second bill
       * appearing in the invoices list unannounced is the surprise §N exists
       * to prevent.
       */
      .then((billed) =>
        navigate(documentPath(id), {
          replace: true,
          ...(billed === null
            ? {}
            : {
                state: {
                  billed: {
                    invoiceId: billed.invoice.id,
                    owedMinor: billed.split.balance.minor,
                    paidMinor: billed.split.paid.minor,
                  },
                },
              }),
        }),
      )
      .catch((cause: unknown) => {
        issuing.current = false
        setIssueProblem(format(strings.builder.couldNotIssue, { reason: String(cause) }))
      })
  }

  finish.current = finishSaving
  // The order this bills, and what it says it comes to.
  const billing = state.draft.type === 'invoice' ? requestBehind(id ?? '', orders) : undefined
  const orderTotal = billing === undefined ? undefined : (firstOf(readOrder(billing), (words) => statedTotal(words, state.draft.currency)) ?? undefined)

  return (
    <BuilderShell
      type={state.draft.type}
      // Absent while creating, so the header reads "New invoice"; otherwise
      // the issued reference, falling back to the plain type name.
      {...(justCreated ? {} : { reference: record?.issuedReference ?? '' })}
      step={state.step}
      // So the shell knows how many steps THIS document runs: a receipt
      // settling an invoice has no items step (§G).
      draft={state.draft}
      dirty={state.dirty}
      lastSavedAt={state.lastSavedAt}
      problems={problems}
      saveAnywhere={against !== undefined}
      onClose={close}
      onSave={save}
      onStep={(target) => {
        // Drafts autosave on step change with a visible saved state (§G).
        void commit(state)
        setState(goToStep(state, clampStep(target, stepKeysFor(state.draft).length)))
      }}
    >
      {newVersionOf !== undefined && (
        <p className="glass mb-3 rounded-2xl px-4 py-3 text-xs">
          {format(strings.revision.explain, { reference: newVersionOf })}
        </p>
      )}
      {standing !== undefined && (
        <button
          type="button"
          className="mb-3 w-full rounded-2xl bg-status-warn-tint px-4 py-3 text-start text-xs text-status-warn"
          onClick={() => navigate(documentPath(standing.id))}
        >
          <span className="block font-semibold">{format(strings.revision.cancelFirst, { reference: standing.issuedReference ?? '' })}</span>
          <span className="mt-0.5 block opacity-80">{strings.revision.openIt}</span>
        </button>
      )}
      {enquiry !== undefined && (
        <button
          type="button"
          className="glass mb-3 min-h-tap w-full rounded-2xl px-4 text-sm font-medium"
          onClick={() => navigate(requestPath(enquiry.id))}
        >
          {format(strings.requests.fromRequest, { number: titleOf(enquiry) })}
        </button>
      )}
      {orderTotal !== undefined && orderTotal !== shownTotalOf({ ...state.draft, status: 'draft', taxRatePpm: effectiveTaxPpm ?? 0, whtRatePpm: effectiveWhtPpm ?? 0 } as DocumentRecord)?.minor && (
        <p role="status" className="glass mb-3 rounded-2xl px-4 py-3 text-sm font-medium">
          {format(strings.assistant.notAsOrder, { total: formatMoney(money(state.draft.currency, orderTotal)) })}
        </p>
      )}
      {twin !== null && (
        <AlreadyMade
          name={twin.issuedReference ?? displayLabels(profile, twin.type, null).printedTitle}
          onOpen={() => navigate(documentPath(twin.id))}
          onAnother={() => {
            twinWanted.current = true
            setTwin(null)
            finish.current()
          }}
          onClose={() => setTwin(null)}
        />
      )}
      <StepBody
          onUsualNote={(note) => actions.updateCompany((stored) => ({ numberingPrefixes: { ...stored.numberingPrefixes, quotationNote: note } }))}
        step={state.step}
        draft={state.draft}
        company={company}
        customers={customers}
        invoices={invoices}
        payments={payments}
        creditNotes={creditNotes}
        owedKnown={!missing.includes('payments') && !missing.includes('creditNotes')}
        reference={composable.reference}
        templateId={design.templateId}
        showLogo={design.showLogo}
        brandColour={design.brandColour}
        discountPercent={design.discountPercent}
        taxLabel={taxLabel}
        problems={problems}
        {...(enquiry === undefined ? {} : { enquiry })}
        composable={composable}
        composeOptions={composeOptions}
        {...(against === undefined ? {} : { against })}
        {...(heardCustomerName === undefined ? {} : { heardCustomerName })}
        onChange={(patch) => {
          setIssueProblem(null)
          setState((latest) => (latest === null ? latest : edit(latest, patch)))
        }}
        onAddCustomer={(fresh) => {
          // One write path: the store creates it and reloads, and the draft
          // points at the new id — so the name typed into the search becomes
          // the customer on the document without anything being retyped (§G).
          void addOnce(actions, fresh).then((created) => {
            setState((latest) =>
              latest === null ? latest : edit(latest, { customerId: created.id, ...writtenFor(latest.draft, created.name) }),
            )
          })
        }}
        onDiscount={(discountPercent) => changeDesign({ discountPercent })}
        onTemplate={(templateId) => changeDesign({ templateId })}
        onToggleLogo={(showLogo) => changeDesign({ showLogo })}
        onBrandColour={(brandColour) => changeDesign({ brandColour })}
        onGoToStep={(target) => setState(goToStep(state, clampStep(target)))}
        onSetUpPayment={() => goToPaymentSettings()}
        onSign={() => {
          setSignProblem(null)
          setSigning(true)
        }}
        {...(signatureUrl === undefined ? {} : { signatureUrl })}
        paymentMethodCount={context.enabledPaymentMethodCount}
        currencies={CURRENCY_CODES}
                onOpenCatalogue={() => {
                  // Remember where we are: this leaves the builder screen.
                  errand.current = true
                  rememberStep(id ?? '', state.step)
                  navigate(settingsPath('items'))
                }}
        /*
         * §G step 2's per-line photo, stored before it is referenced (§P).
         *
         * The same order as the signature pad: the asset is written, and only
         * the id it comes back with reaches the draft. A line pointing at an
         * asset the repository never accepted would print a broken thumbnail
         * on a document claiming to show the goods.
         */
        onStoreItemPhoto={(dataUrl) =>
          actions.storeAsset('item_photo', dataUrl).then((asset) => asset.id)
        }
        photoUrls={photoUrls}
        onRememberItem={(item) => {
          void actions.rememberItem({
            name: item.name,
            ...(item.unitPriceMinor === undefined
              ? {}
              : { lastPrice: { currency: state.draft.currency, minor: item.unitPriceMinor } }),
            ...(item.unit === undefined ? {} : { unit: item.unit }),
            ...(item.barcode === undefined ? {} : { barcode: item.barcode }),
          })
        }}
        // §H's live preview. It was `null` since this screen was written,
        // so sixteen designs were chosen blind and the first sight of the
        // choice came a step later, on Review.
        preview={
          <LivePreview
            document={composable}
            templateId={design.templateId}
            composeOptions={composeOptions}
            brandColour={design.brandColour}
          />
        }
      />
      {signing && (
        <div className="mt-3">
          <SignaturePad
            onClose={() => setSigning(false)}
            {...(signProblem === null ? {} : { error: signProblem })}
            {...(defaultSignatureId === undefined
              ? {}
              : { onUseDefault: () => signWith(defaultSignatureId) })}
            onUse={(drawn) => {
              // Stored first, then referenced. A draft pointing at an asset
              // the repository never accepted would print a blank signature
              // and claim to be signed (§P).
              void actions
                .storeAsset('signature', drawn.dataUrl)
                .then((asset) => signWith(asset.id))
                .catch((cause: unknown) => {
                  setSignProblem(
                    format(strings.signature.failed, {
                      reason: cause instanceof Error ? cause.message : String(cause),
                    }),
                  )
                })
            }}
          />
        </div>
      )}
      {issueProblem !== null && (
        <p
          className="mt-3 rounded-xl bg-status-warn-tint px-3 py-2.5 text-sm font-medium text-status-warn"
          role="alert"
        >
          {issueProblem}
        </p>
      )}
      <span className="sr-only">{typeLabel(profile, state.draft.type)}</span>
    </BuilderShell>
  )
}
