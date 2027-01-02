/**
 * The saved document (§G).
 *
 * §Q put this screen in Phase 2 and it was the one that never got built, which
 * is why the paid-so-far bar, the payments list, the chase row and the Repeat
 * toggle had nowhere to live. This is their host, and nothing more: every
 * piece below already existed and is tested on its own.
 *
 * The rules it has to hold:
 *
 *  · **An issued document is immutable** (Rule #5). There is no edit control
 *    here for one — corrections are cancel, credit or reissue.
 *  · **Money moves only through the ledger** (Rule #3). The payment sheet
 *    records a payment; nothing here sets a paid flag.
 *  · **A receipt is a view of a payment.** Its button derives one from a
 *    payment that already exists and cannot invent an amount.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'

import { useCompany } from '../context'
import { useWhy } from '../hasBin'
import { useAppData } from '../store'
import { NotHere, PartlyUnavailable, lacking } from '../Unavailable'
import { HOME, documentPath, editDocumentPath, listPath, newDocumentPath } from '../paths'
import { useGoBack } from '../useGoBack'
import {
  BillBalanceError,
  balanceInvoiceDraft,
  billBalanceKeyFor,
} from '../../features/payments/billBalance'
import { type Payment, effectivePayments } from '../../domain/payments/ledger'
import { deductionsFrom } from '../../domain/payments/balanceStatement'
import { canBillBalance, liveFollowUpFor } from '../../domain/payments/supersession'
import { nextSequence } from '../../features/documents/reference'
import { PageHeader, SayWhy, Sheet, SheetHead, SkeletonList, StatusBadge } from '../../ui'
import { BuilderCard } from '../../features/documents/BuilderCard'
import { LivePreview } from '../../features/documents/LivePreview'
import { DownloadNote, useDownload } from '../../share/Download'
import { ActionBar } from '../../features/documents/ActionBar'
import { documentActions, type ActionId } from '../../features/documents/actions'
import { draftOf } from '../../features/documents/composition'
import { templateById } from '../../pdf/templates'
import { PaidSoFarBar } from '../../features/payments/PaidSoFarBar'
import { PaymentList, RecordPaymentSheet } from '../../features/payments/PaymentList'
import { planUndo } from '../../features/payments/undoPayment'
import { ConfirmSheet } from '../../ui/ConfirmSheet'
import { RepeatToggle } from '../../features/recurring/RepeatToggle'
import { ConvertSheet } from '../../features/documents/ConvertSheet'
import { VoidSheet } from '../../features/documents/VoidSheet'
import { VoidError, type VoidableDocument, canVoid, voidDocument } from '../../features/documents/void'
import { CreditNoteSheet } from '../../features/credits/CreditNoteSheet'
import {
  canRevise,
  reviseDocument,
  supersededBy,
} from '../../features/documents/revision'
import { answerOn, answerQuotation, answersFor } from '../../features/documents/answer'
import {
  canReissue,
  reasonsReissueIsBlocked,
  voidAndReissue,
} from '../../features/payments/reissue'
import { SignDeliverySheet } from '../../features/delivery/SignDeliverySheet'
import { attachDeliveryPhoto, canAttachPhoto } from '../../features/delivery/photo'
import { PhotoButton } from '../../features/photos/PhotoButton'
import {
  DeliverySignError,
  canSign,
  nextDeliveryStep,
  signDelivery,
} from '../../features/delivery/sign'
import { CreditNoteError, issueCreditNote } from '../../features/credits/issue'
import {
  ConvertError,
  convertDocument,
  conversionsOf,
} from '../../features/documents/convert'
import { paidSoFar, prefillAmount, recordPayment } from '../../features/payments/record'
import {
  receiptForPayment,
  receiptKeyFor,
  receiptRecordFor,
} from '../../features/payments/receiptFlow'
import { draftChase } from '../../features/payments/chase'
import { allocationsAgainstInvoice, invoiceOutstanding } from '../../domain/payments/ledger'
import { TYPE_PALETTE } from '../../ui/tokens'
import { displayLabels, label, labelInSentence as typeInSentence } from '../../domain/locale/profile'
import { formatMoney } from '../../features/customers/formatMoney'
import { money } from '../../domain/money/money'
import { format } from '../../domain/locale/data/strings'
import { ShareSheet } from '../../share/ShareSheet'
import { pageOf, pdfOf } from '../page'
import { SigningLinkSheet } from '../../features/links/SigningLinkSheet'
import type { SharePort } from '../../share/port'
import { useReview } from '../ReviewHost'
import { createWebSharePort } from '../../share/web'
import { todayIso } from '../../domain/dates/calendar'
import { lastShared, shareCount, shareEventFor } from '../../share/events'
import { SendText } from '../../share/SendText'
import { internationalDigits } from '../../domain/locale/data/dial-codes'
import { shareTextFor } from '../../share/text'
import { deviceId } from '../device'
import { buildReference } from '../../features/documents/reference'
import { freezeLabels, numberingPrefix } from '../../domain/locale/profile'
import { balanceDue } from '../../domain/payments/balanceStatement'
import { holdOpen } from '../intake/unsaved'
import { planSettlement } from '../../features/payments/settleAndBill'
import type { DocumentRecord } from '../../data/repositories'
import type { DocumentType } from '../../domain/documents/types'
import { displayStatus, issueContextOf, totalOf } from '../derive'
import { settingsPath } from '../paths'
import { validateForIssue } from '../../features/documents/builder'
import { templateIdOf } from '../../features/documents/composition'
import { asLettered } from '../../features/documents/onLetter'
import { ChainCard } from '../../features/documents/ChainCard'
import { goodsOf, orderOf } from '../../domain/deliveries/ledger'
import { GoodsBar } from '../../features/deliveries/GoodsBar'
import { startedFor } from '../../features/deliveries/next'
import { useDeliver } from '../useDeliver'
import { rememberStep } from '../../features/documents/builderStep'
import { ReviewBand } from '../../features/documents/ReviewBand'
import { localDay } from '../../domain/dates/calendar'

export function DocumentScreen({ today = todayIso() }: { today?: string }) {
  const { id } = useParams<{ id: string }>()
  /*
   * WHAT THE SAVE JUST PRODUCED BESIDES THIS (§G, §N).
   *
   * A short-paid cash sale makes an invoice for the remainder, and a second
   * document appearing in the invoices list unannounced is exactly the
   * surprise §N forbids. It rides in route state rather than on the record
   * because it is a fact about how somebody ARRIVED — reopening this receipt
   * tomorrow is the same document and is not news.
   */
  const arrivedWith = useLocation().state as {
    billed?: { invoiceId: string; owedMinor: number; paidMinor: number }
    fromQuotation?: { quotationId: string; invoiceId: string }
    /** The list row that sent us here, and what it offered (§G). */
    rowAction?: 'record_payment' | 'sign'
    /** Saved, and not issued: something was still missing. */
    keptAsDraft?: boolean
  } | null
  const billedAlso = arrivedWith?.billed
  /**
   * The offer this began as, when it began as one (§G).
   *
   * A paid quotation produces a bill AND its receipt in one act, so two
   * documents appear that the owner never asked for by name. §N says that is
   * said rather than discovered in a list on Thursday.
   */
  const cameFromQuotation = arrivedWith?.fromQuotation
  const rowAction = arrivedWith?.rowAction
  const { profile, repositories, showDate, strings } = useCompany()
  const review = useReview()
  const {
    company,
    customers,
    documents,
    payments,
    shares,
    creditNotes,
    assets,
    recurrences,
    requests,
    orders,
    loading,
    actions,
    isOwner,
    missing: unread,
  } = useAppData()
  const navigate = useNavigate()
  const deliver = useDeliver()

  const [tone, setTone] = useState<'softer' | 'firmer' | null>(null)
  const [sharing, setSharing] = useState(false)
  const download = useDownload()
  const [converting, setConverting] = useState(false)
  const [convertProblem, setConvertProblem] = useState<string | null>(null)
  const [voiding, setVoiding] = useState(false)
  const [reissuing, setReissuing] = useState(false)
  /*
   * WHAT A RECORDED PAYMENT JUST PRODUCED, so the confirmation can name both
   * documents and let the owner open either (§K).
   */
  const [settled, setSettled] = useState<{
    /** Null while its papers are still being made: the money is already in. */
    receiptId: string | null
    balanceId: string | null
  } | null>(null)
  const [isSavingPayment, setSavingPayment] = useState(false)
  /** A payment nobody answered about keeps its key: tried again, it is the one payment and never two. */
  const unanswered = useRef<{ readonly of: string; readonly key: string } | null>(null)
  /** Finished when the papers of the last payment are. */
  const making = useRef<Promise<void>>(Promise.resolve())
  const [settlementProblem, setSettlementProblem] = useState<string | null>(null)
  const [billProblem, setBillProblem] = useState<string | null>(null)
  const [voidProblem, setVoidProblem] = useState<string | null>(null)
  const [signing, setSigning] = useState(false)
  /*
   * WHAT THE ROW SENT US TO DO (§G).
   *
   * The list row NAVIGATES and never writes — so arriving here is the moment
   * the thing it offered actually opens, with the document on screen behind
   * it. "Record payment" reveals the action panel where that button lives;
   * "Sign" opens the signing sheet.
   *
   * A ref, not a dependency: this must happen once on arrival and never
   * again, and re-running it would reopen a sheet somebody had just closed.
   */
  const actedOnArrival = useRef(false)
  const [signProblem, setSignProblem] = useState<string | null>(null)
  const [revisionProblem, setRevisionProblem] = useState<string | null>(null)
  const [reissueProblem, setReissueProblem] = useState<string | null>(null)
  const [answerProblem, setAnswerProblem] = useState<string | null>(null)
  const [crediting, setCrediting] = useState(false)
  const [linking, setLinking] = useState(false)
  const [photoOpen, setPhotoOpen] = useState(false)
  const [answering, setAnswering] = useState(false)
  const [repeating, setRepeating] = useState(false)
  const [paying, setPaying] = useState(false)

  /*
   * The row's offer, opened once the document is here (§G).
   *
   * This is where the journey ends and the real control appears — with the
   * document on screen behind it, which is the whole reason the list itself
   * never writes.
   */
  useEffect(() => {
    if (rowAction === undefined || actedOnArrival.current) return
    actedOnArrival.current = true
    if (rowAction === 'record_payment') setPaying(true)
    if (rowAction === 'sign') setSigning(true)
  }, [rowAction])
  const [creditProblem, setCreditProblem] = useState<string | null>(null)

  // One port per mount.
  const port = useMemo(() => createWebSharePort(), [])

  const record = documents.find((document) => document.id === id)
  /*
   * The FALLBACK is this document's own list, not Home. A shared link opened
   * cold has no history behind it, and the nearest sensible place above an
   * invoice is the invoices — which is also what the person would have
   * reached had they arrived the ordinary way.
   */
  const goBack = useGoBack(record === undefined ? HOME : listPath(record.type))

  /*
   * §G's "void and reissue", as one act.
   *
   * A receipt cannot be corrected any other way: it is immutable once issued
   * (Rule #5), and a credit note is an INVOICE correction — crediting a
   * receipt would mean money going back to the customer, which is a refund
   * rather than a typo.
   *
   * Cancel first, then draw. If the second write does not land the owner is
   * not stuck: a cancelled receipt does not count as the payment's receipt,
   * so the payment's own Receipt button offers to draw one. The recovery path
   * is the ordinary path.
   */
  const reissueReceipt = (reason: string): void => {
    setReissuing(false)
    if (record === undefined) return
    setReissueProblem(null)
    let plan
    try {
      plan = voidAndReissue(record, {
        payments,
        description: format(strings.newReceipt.lineAgainst, {
          label: typeInSentence(profile, 'invoice'),
          reference: linkedInvoice?.issuedReference ?? '',
        }),
      })
    } catch (cause) {
      setReissueProblem(
        format(strings.reissue.failed, {
          reason: cause instanceof Error ? cause.message : String(cause),
        }),
      )
      return
    }
    void actions
      .transition(plan.voidId, 'void', reason)
      .then(() => actions.createDraftWithKey(plan.replacement, plan.idempotencyKey))
      .then((created) => navigate(editDocumentPath(created.id)))
      .catch((cause: unknown) => {
        setReissueProblem(
          format(strings.reissue.failed, {
            reason: cause instanceof Error ? cause.message : String(cause),
          }),
        )
      })
  }
  // Derived, never stored on the screen — the same rule as every other piece
  // of truth here (§C: derived states are computed at read time).
  /*
   * `null` from the store means this backend has no repeats at all — not that
   * this document has none. The two must not collapse into each other here:
   * treating "unavailable" as "off" is what draws a working-looking toggle
   * over a feature that cannot do anything (§N).
   */
  const repeatsUnavailable = recurrences === null
  const recurrence = recurrences?.find((row) => row.sourceDocumentId === id) ?? null
  const customer = customers.find((row) => row.id === record?.customerId)

  const [discarding, setDiscarding] = useState(false)
  const deleteDraftWhy = useWhy(strings.savedDocument.deleteDraftWhy)

  const mine = useMemo(
    () =>
      record === undefined
        ? []
        : payments.filter((payment) =>
            payment.allocations.some((allocation) => allocation.invoiceId === record.id),
          ),
    [payments, record],
  )

  if (loading) return <SkeletonList rows={4} label={strings.common.loading} />
  if (record === undefined || id === undefined) return <NotHere to={HOME} />

  const labels = displayLabels(profile, record.type, record.frozenLabels)
  const context = { profile, strings, today }
  /*
   * TO BE LOOKED AT, NOT ACTED ON, while any part of it could not be read. A
   * payment taken twice, or a page sent without its signature or the name it
   * is for, is worse than waiting for "Try again".
   */
  const without = lacking({ missing: unread }, record.type === 'invoice' || record.type === 'receipt' ? ['customers', 'assets', 'payments', 'creditNotes'] : ['customers', 'assets'])
  const page = pageOf({ company, customers, documents, payments, assets, requests, orders }, record, context)
  const makeFile = () => pdfOf(page, record, context)
  const { document: composable, design, composeOptions } = page
  const template = templateById(design.templateId)
  if (without.length > 0) {
    return (
      <div className="pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <PageHeader
          title={labels.printedTitle}
          eyebrow={record.issuedReference ?? strings.savedDocument.notIssuedYet}
          accent={TYPE_PALETTE[record.type].accent}
          deep={TYPE_PALETTE[record.type].deep}
          onBack={goBack}
          backLabel={strings.common.back}
        />
        <PartlyUnavailable parts={without} />
        <div className="px-3.5 pt-3">
          <div className="a4-sheet">
            <LivePreview document={composable} templateId={design.templateId} composeOptions={composeOptions} brandColour={design.brandColour} />
          </div>
        </div>
      </div>
    )
  }
  const total = totalOf(record)
  const isInvoice = record.type === 'invoice'
  // Real credit notes, not an empty list: a credited invoice owes less, and
  // every figure on this screen has always been ready to be told (§E).
  const mineCredits = creditNotes.filter((note) => note.invoiceId === record.id)

  /*
   * The other end of a balance follow-up, in both directions.
   *
   * `billsBalanceOf` is what THIS document follows; `balanceBilledBy` is the
   * document that follows THIS one. Looked up rather than stored twice: one
   * link, read from both sides, so the two can never disagree about each
   * other.
   */
  const billsBalanceOf = documents.find((doc) => doc.id === record.billsBalanceOfId)
  /*
   * THE ONE THAT IS ACTUALLY ASKING, not the first one with the link on it.
   *
   * `liveFollowUpFor` is the question — a draft has not asked yet, a
   * cancelled one has stopped asking, a replaced one has handed the question
   * to its successor — and every other reader of this relationship already
   * uses it: Home's Outstanding, the customer balance, the ageing report, the
   * status badge, and the gate on offering a second follow-up. This screen,
   * the one that NAMES the document, searched the list itself and took
   * whatever came first.
   *
   * Found by walking it (§Q Phase 7). Cancel a follow-up and the original
   * said, in one column, inches apart: "The balance of this is billed on
   * INV-0004" · "₦100,000.00 billed on INV-0004" · "Invoice the balance" —
   * the offer appearing precisely because `canBillBalance` knew that document
   * had stopped asking. Record a second part payment and the banner named
   * INV-0004 while the toast, the list and the debt itself had moved to
   * INV-0005: the right amount beside the wrong reference, pointing at a
   * document marked "Replaced by" and showing a different figure.
   *
   * A DRAFT STILL SHOWS, which is this file's existing behaviour and a
   * separate question from the one the walk found. The strip below is
   * unaffected either way: it asks for `live`, so a draft follow-up leaves
   * the paid-so-far bar in place, exactly as before.
   */
  const live = liveFollowUpFor(record.id, documents)
  const balanceBilledBy =
    live ??
    documents.find((doc) => doc.billsBalanceOfId === record.id && doc.status === 'draft')

  /*
   * ASKING FOR THE REST — what is still owed on a part-paid invoice.
   *
   * Null on everything else. "Part paid" rather than "anything owed" is the
   * condition, deliberately: an invoice nobody has paid does not want a SECOND
   * invoice for the same money, it wants chasing, which is already one of its
   * four actions. This is for the case those four do not cover — some money
   * came in, and the rest has to be asked for on a document the frozen
   * original cannot become (Rule #5).
   */
  const billable = (() => {
    if (record.type !== 'invoice') return null
    if (record.status === 'draft' || record.status === 'void') return null
    /*
     * ONE FOLLOW-UP AT A TIME. Two live ones would each claim the same
     * balance, which is the double count again by another route. A CANCELLED
     * one does not block: the balance came back to this invoice, so asking
     * again is exactly what somebody would want to do next.
     */
    if (!canBillBalance(record.id, documents)) return null
    const bar = paidSoFar(record.id, total, payments, mineCredits)
    if (bar.left.minor <= 0 || bar.paid.minor <= 0) return null
    return bar.left
  })()

  /**
   * What a recorded payment produces, performed (§K, §V).
   *
   * `planSettlement` decides; this writes. Split that way because the
   * decisions — settled exactly, a fifth instalment, an invoice already
   * followed up — are the part worth testing without a store or a clock.
   *
   * EACH DOCUMENT IS CREATED THEN ISSUED THROUGH THE ORDINARY PATH.
   * `issueDocument` is where the reference, the frozen labels and the total
   * settle together (§M, Rule #5); a document issued by a shortcut beside it
   * would be the one in the app whose numbering came from somewhere else.
   *
   * ISSUED, NOT LEFT AS DRAFTS. A draft asks for nothing — the balance
   * invoice has to be live for `supersession.ts` to move the debt onto it,
   * and a draft receipt is evidence nobody has been given. The owner asked
   * for both to exist without another tap, and a document that exists but
   * does not count would not be that.
   */
  /** One past the highest ISSUED reference of this type (§M). */
  const sequenceFor = (type: DocumentType): number =>
    nextSequence(
      documents.filter((row) => row.type === type).map((row) => row.issuedReference),
    )

  const settleAndBill = async ({
    input,
    customerId,
  }: {
    input: { amount: ReturnType<typeof money>; method: string; reference?: string }
    customerId: string
  }): Promise<void> => {
    setSettlementProblem(null)
    const owedBefore = paidSoFar(record.id, total, payments, mineCredits).left

    const about = JSON.stringify([record.id, input.amount.minor, input.reference ?? '', owedBefore.minor])
    if (unanswered.current?.of !== about) unanswered.current = { of: about, key: `payment.record:${crypto.randomUUID()}` }
    setSettled(null)
    setSavingPayment(true)
    const recorded = await actions.recordPayment(
      recordPayment({
        // The repository mints the real id; this one only needs to be stable
        // for the allocation it builds below.
        id: `pending:${record.id}:${Date.now()}`,
        customerId,
        amount: input.amount,
        paidAt: new Date().toISOString(),
        method: input.method,
        invoiceId: record.id,
        invoiceTotal: total,
        existingPayments: payments,
        creditNotes: mineCredits,
        ...(input.reference === undefined ? {} : { reference: input.reference }),
      }),
      unanswered.current.key,
    )
    unanswered.current = null
    // The account has the money. Its papers take two more answers, and nobody waits for those.
    setSavingPayment(false)
    setSettled({ receiptId: null, balanceId: null })

    if (company === null || record.type !== 'invoice') return

    const plan = planSettlement({
      invoice: record,
      payment: recorded,
      /*
       * Every payment INCLUDING the one just recorded, as calendar days in
       * the company's own calendar (§E) — a payment stores an instant and a
       * document prints a date.
       */
      deductions: deductionsFrom(
        allocationsAgainstInvoice(record.id, record.currency, [...payments, recorded]).map(
          (allocation) => ({ ...allocation, paidAt: localDay(allocation.paidAt) }),
        ),
        record.currency,
      ),
      outstandingBefore: owedBefore,
      documents,
      today: localDay(new Date().toISOString()),
      receiptDescription: format(strings.newReceipt.lineAgainst, {
        label: typeInSentence(profile, 'invoice'),
        reference: record.issuedReference ?? '',
      }),
    })

    const issueNow = async (
      fields: Parameters<typeof actions.createDraftWithKey>[0],
      key: string,
      type: DocumentType,
      totalMinor: number,
    ): Promise<DocumentRecord> => {
      const created = await actions.createDraftWithKey(fields, key)
      // Already issued by an earlier attempt: the key returned that one (§M).
      if (created.status !== 'draft') return created
      const issued = buildReference({
        prefix: company.numberingPrefixes?.[type] ?? numberingPrefix(profile, type),
        sequence: sequenceFor(type),
        fromReservedBlock: false,
        deviceId: deviceId(),
      })
      await actions.issue(created.id, {
        reference: issued,
        frozenLabels: freezeLabels(profile, type),
        totalMinor,
      })
      return created
    }

    try {
      const receipt = await issueNow(
        plan.receipt.fields as Parameters<typeof actions.createDraftWithKey>[0],
        plan.receipt.key,
        'receipt',
        recorded.amount.minor,
      )
      const balance =
        plan.balance === null
          ? null
          : await issueNow(
              plan.balance.fields as Parameters<typeof actions.createDraftWithKey>[0],
              plan.balance.key,
              'invoice',
              balanceDue(
                money(record.currency, plan.balance.fields.billedTotalMinor),
                plan.balance.fields.deductions.map((row: { paidAt: string; amountMinor: number }) => ({
                  paidAt: row.paidAt,
                  amount: money(record.currency, row.amountMinor),
                })),
              ).minor,
            )
      setSettled({ receiptId: receipt.id, balanceId: balance?.id ?? null })
    } catch (cause) {
      setSettled(null)
      /*
       * THE MONEY LANDED. Whatever went wrong here, the payment is recorded
       * and Outstanding is right — so this says what is missing rather than
       * anything that reads like a failed payment.
       */
      setSettlementProblem(
        format(strings.payments.billBalanceFailed, {
          reason: cause instanceof Error ? cause.message : String(cause),
        }),
      )
    }
  }

  const billTheBalance = (): void => {
    if (billable === null) return
    setBillProblem(null)
    let next
    try {
      next = balanceInvoiceDraft({
        invoice: record,
        /*
         * EVERY payment against this invoice, with its date — the document
         * prints them one line each, so the customer can see that this is a
         * remainder rather than a second bill for the whole job.
         */
        deductions: deductionsFrom(
          /*
           * THE DAY THE MONEY ARRIVED, in the company's calendar (§E) — a
           * payment stores an instant, and a document prints a date. Slicing
           * the instant would date a payment in UTC, which west of Greenwich
           * is tomorrow for the last hours of every evening.
           */
          allocationsAgainstInvoice(record.id, record.currency, payments).map((allocation) => ({
            ...allocation,
            paidAt: localDay(allocation.paidAt),
          })),
          record.currency,
        ),
        today: localDay(new Date().toISOString()),
        /*
         * The live balance invoice this one takes over from, if any. The
         * manual action is gated on there being none (see `billable` above),
         * so this is undefined here — it is the automatic path on recording a
         * part payment that replaces.
         */
        ...(liveFollowUpFor(record.id, documents) === undefined
          ? {}
          : { replacesId: liveFollowUpFor(record.id, documents)!.id }),
      })
    } catch (cause) {
      // The domain hands back a CODE; the words are the catalogue's (Rule #4).
      const why =
        cause instanceof BillBalanceError
          ? (strings.payments.billBalanceWhy[cause.reason] ?? cause.reason)
          : cause instanceof Error
            ? cause.message
            : String(cause)
      setBillProblem(format(strings.payments.billBalanceFailed, { reason: why }))
      return
    }
    /*
     * Keyed on the invoice AND the balance (§M): two taps make one draft, and
     * a later follow-up at a different remainder is a different act with its
     * own key rather than silently returning the first one.
     */
    void actions
      .createDraftWithKey(next, billBalanceKeyFor(record.id, billable.minor))
      .then((created) => navigate(editDocumentPath(created.id)))
      .catch((cause: unknown) => {
        setBillProblem(
          format(strings.payments.billBalanceFailed, {
            reason: cause instanceof Error ? cause.message : String(cause),
          }),
        )
      })
  }
  const status = displayStatus(record, payments, today, mineCredits, documents)

  /** The mark on this document, resolved from the id it holds (§E). */
  /*
   * The proof card shows the RECIPIENT's mark, not the business's. It read
   * `signatureAssetId` — which is the sender's — and only appeared to work
   * because signing used to overwrite that field with the customer's asset.
   */
  const signatureUrl = assets.find((asset) => asset.id === record.signerSignatureAssetId)?.dataUrl
  const deliveryPhotoUrl = assets.find((asset) => asset.id === record.deliveryPhotoAssetId)
    ?.dataUrl

  // Where this offer sits in its chain — all derived, nothing stored (§G).
  const newerRevision = supersededBy(documents, record.id)
  const revisedFrom = documents.find((row) => row.id === record.supersedesId) ?? null

  /** §E `related_invoice_id`: what a receipt's payment settled, if anything. */
  const linkedInvoice = documents.find((row) => row.id === record.linkedInvoiceId) ?? null

  /** What the customer could still say, and what they already said (§G). */
  const answers = answersFor(record)
  const recordedAnswer = answerOn(record)
  const outstanding = invoiceOutstanding(record.id, total, payments, mineCredits)

  /** §G's next revision: the same work on a new draft, the original untouched. */
  const makeRevision = () => {
  setRevisionProblem(null)
  let revised
  try {
    revised = reviseDocument(record, { documents, on: today })
  } catch (cause) {
    setRevisionProblem(
      format(strings.revision.failed, {
        reason: cause instanceof Error ? cause.message : String(cause),
      }),
    )
    return
  }
  void actions
    .createDraftWithKey(
      {
        type: revised.draft.type,
        status: 'draft',
        currency: revised.draft.currency,
        lineItems: revised.draft.lineItems,
        totalMinor: 0,
        supersedesId: revised.supersedesId,
        ...(revised.draft.terms === undefined ? {} : { terms: revised.draft.terms }),
        ...(revised.draft.customerId === undefined
          ? {}
          : { customerId: revised.draft.customerId }),
        ...(revised.draft.issueDate === undefined
          ? {}
          : { issueDate: revised.draft.issueDate }),
        ...(revised.draft.signatureAssetId === undefined
          ? {}
          : { signatureAssetId: revised.draft.signatureAssetId }),
      },
      revised.idempotencyKey,
    )
    .then((created) => navigate(editDocumentPath(created.id)))
    .catch((cause: unknown) => {
      setRevisionProblem(
        format(strings.revision.failed, {
          reason: cause instanceof Error ? cause.message : String(cause),
        }),
      )
    })
  }

  const chase = (() => {
    if (!isInvoice || outstanding.minor <= 0 || tone === null) return null
    try {
      return draftChase(
        {
          customerName: customer?.name ?? '',
          businessName: company?.name ?? '',
          reference: record.issuedReference ?? '',
          outstanding,
          currency: record.currency,
          formatAmount: (amount) => formatMoney(amount),
          templates: strings.chase,
          ...(record.dueDate === undefined ? {} : { dueDate: showDate(record.dueDate) }),
          ...(company?.bankFields === undefined ? {} : { bankValues: company.bankFields }),
        },
        tone,
        today,
      )
    } catch {
      return null
    }
  })()

  const shareText = shareTextFor({
    document: {
      type: record.type,
      reference: record.issuedReference,
      frozenLabels: record.frozenLabels,
      ...(customer === undefined ? {} : { customerName: customer.name }),
      // A delivery document carries no money anywhere, so none goes out in
      // its message either (§G, §I, §V).
      ...(isInvoice ? { total } : {}),
      ...(isInvoice && outstanding.minor > 0 ? { outstanding } : {}),
      ...(record.dueDate === undefined ? {} : { dueDate: showDate(record.dueDate) }),
    },
    businessName: company?.name ?? '',
    profile,
    strings: strings.share,
    formatAmount: (amount) => formatMoney(amount),
    fill: format,
  })

  const order = orderOf(documents, record)
  const goods = goodsOf(documents, record)
  /*
   * Billing a delivery that went out on an offer bills the offer: that is where
   * the prices are, and the rest of what was ordered.
   */
  const billFrom = record.type === 'waybill' && order?.type === 'quotation' ? order : record

  // §G's "links persist", read rather than written: the original is immutable,
  // so what came from it is found by the link on the new document.
  const madeFromThis: Partial<Record<typeof record.type, string>> = {}
  for (const made of conversionsOf(documents, billFrom.id)) if (made.status !== 'void') madeFromThis[made.type] = made.id
  if (record.type === 'waybill' && order?.type === 'invoice') madeFromThis.invoice = order.id

  const voidable: VoidableDocument = {
    id: record.id,
    type: record.type,
    status: record.status,
    currency: record.currency,
    total,
  }


  const timesShared = shareCount(shares, record.id)
  const latestShare = lastShared(shares, record.id)

  const offered = documentActions({
    type: record.type,
    status: record.status,
    answerable: answers.length > 0,
    linkable: repositories.publicPages,
    revisable: canRevise(record) && newerRevision === null,
    owes: isInvoice && outstanding.minor > 0 && record.customerId !== undefined,
    billable: billable !== null,
    repeatable:
      !repeatsUnavailable && (recurrence === null || recurrence.endedOn !== undefined),
    // Not when a card above already names the invoice and opens it.
    ...(linkedInvoice === null || cameFromQuotation !== undefined || billedAlso !== undefined
      ? {}
      : { linkedInvoiceId: linkedInvoice.id }),
    reissuable: isOwner && canReissue(record, payments),
    dispatched: nextDeliveryStep(record) === null,
    hasPhoto: deliveryPhotoUrl !== undefined,
    cancellable: isOwner && (canVoid(voidable, payments) || isInvoice),
  })

  const a = strings.savedDocument.action
  const actionLabels: Readonly<Record<ActionId, string>> = {
    continue_editing: strings.savedDocument.continueEditing,
    delete_draft: strings.savedDocument.deleteDraft,
    share_pdf: a.sharePdf,
    download_pdf: strings.share.download,
    convert: a.convert,
    record_payment: a.recordPayment,
    chase: a.chase,
    bill_balance: strings.payments.billBalance,
    repeat: strings.recurring.repeat,
    credit: strings.credits.sheetTitle,
    // Rule #4: "Edit quotation", in whatever word this business uses for one.
    edit: format(a.edit, { label: typeInSentence(profile, record.type) }),
    record_answer: a.recordAnswer,
    copy_accept_link: a.copyAcceptLink,
    they_paid: a.theyPaid,
    open_invoice: a.openInvoice,
    void_and_reissue: a.voidAndReissue,
    send_out: strings.signature.sendOnItsWay,
    sign: a.copySigningLink,
    add_photo: a.addPhoto,
    cancel: format(strings.voidIt.title, { label: typeInSentence(profile, record.type) }),
  }

  const attachPhoto = async (dataUrl: string): Promise<void> => {
    // Stored first, then referenced: a document may only name an asset the
    // repository accepted (§P).
    const asset = await actions.storeAsset('delivery_photo', dataUrl)
    const attached = attachDeliveryPhoto(record, asset.id)
    await actions.attachDeliveryPhoto(attached.documentId, attached.assetId)
    setPhotoOpen(false)
  }

  const repeat = (
    <RepeatToggle
      recurrence={recurrence}
      unavailable={repeatsUnavailable}
      today={today}
      onStart={() => {
        void actions.startRepeat(record.id, record.issueDate ?? today)
      }}
      onStop={() => {
        void actions.stopRepeat(record.id, today)
      }}
    />
  )

  /** What a draft still wants before it can be issued (§G step 5). */
  const missing =
    record.status === 'draft'
      ? validateForIssue(unread.includes('customers') ? draftOf(record) : asLettered(draftOf(record), templateIdOf(record.templateId), customers), issueContextOf(company, record, payments, { documents, record, lines: record.lineItems }))
      : []

  /** Each opens the one place that does the job; none does it here twice. */
  const act = (action: ActionId): void => {
    switch (action) {
      // In place of this page: Save brings it back, and Back from it should
      // go where this was opened from, not to this page again.
      case 'continue_editing':
        return void navigate(editDocumentPath(record.id), { replace: true })
      case 'delete_draft':
        return setDiscarding(true)
      case 'share_pdf':
        return setSharing(true)
      case 'download_pdf':
        return download.start(makeFile)
      case 'convert':
        return setConverting(true)
      // The honest route to a receipt: §G says it follows money ARRIVING.
      case 'record_payment':
        return setPaying(true)
      case 'chase':
        return setTone('softer')
      case 'bill_balance':
        return billTheBalance()
      case 'repeat':
        return setRepeating(true)
      case 'credit':
        setCreditProblem(null)
        return setCrediting(true)
      // An issued one is never altered (Rule #5): this is a copy that takes
      // its place, and the builder says so.
      case 'edit':
        return makeRevision()
      case 'record_answer':
        return setAnswering(true)
      case 'copy_accept_link':
        return setLinking(true)
      // The receipt flow does the whole act: it bills the quotation, issues
      // that invoice, and opens where the money is recorded.
      case 'they_paid':
        return void navigate(newDocumentPath('receipt'), { state: { quotationId: record.id } })
      case 'open_invoice':
        if (record.linkedInvoiceId !== undefined) navigate(documentPath(record.linkedInvoiceId))
        return
      case 'void_and_reissue':
        return setReissuing(true)
      case 'send_out':
        void actions.transition(record.id, 'dispatched')
        return
      // The pad first, because the customer is usually standing there; a link
      // for one who is not is offered inside it.
      case 'sign':
        setSignProblem(null)
        return setSigning(true)
      case 'add_photo':
        return setPhotoOpen(true)
      case 'cancel':
        setVoidProblem(null)
        return setVoiding(true)
    }
  }

  /*
   * NO NAV BELOW THIS PAGE, so no room reserved for one.
   *
   * `pb-28` was 7rem of empty space held open for a floating pill that this
   * screen no longer draws — a blank band under the last control, which is the
   * gap that makes a removed element look like a bug. What stays is the gesture
   * area, which is a property of the DEVICE and does not care which route is on
   * screen.
   */
  return (
    <div className="pb-[max(1.25rem,env(safe-area-inset-bottom))]">
      <PageHeader
        title={labels.printedTitle}
        eyebrow={record.issuedReference ?? strings.savedDocument.notIssuedYet}
        accent={TYPE_PALETTE[record.type].accent}
        deep={TYPE_PALETTE[record.type].deep}
        /*
         * THE WAY OFF THIS SCREEN. It had none: the floating nav pill was the
         * only exit, and it was also the thing sitting on top of the four
         * actions. Removing it without this would have left the screen with
         * no way out except Android's hardware button — which is the one
         * platform being tested, and would have hidden the problem on every
         * other.
         *
         * `history.back()`, not a path: Customers → customer → invoice →
         * Back reaches the CUSTOMER, which is where the person came from.
         * `useGoBack` supplies the list as the fallback for the case with no
         * history behind it — a shared link, a notification, a cold start.
         */
        onBack={goBack}
        backLabel={strings.common.back}
        {...(customer === undefined ? {} : { subtitle: customer.name })}
        trailing={<StatusBadge status={status} label={strings.statuses[status] ?? status} />}
      />

      {/*
        THE SECOND DOCUMENT, NAMED (§G, §N).

        A cash sale that was short paid produces a bill for the remainder, and
        the owner did nothing to ask for it. An invoice appearing in the list
        unannounced is the surprise §N forbids, so the receipt says what was
        made, what each one is for, and offers the way to it.

        The receipt's own reference is in the header above this, which is why
        only the invoice carries a control: a link to the page you are already
        on is a control that does nothing.
      */}
      {/*
        THE OFFER, THE BILL AND THE EVIDENCE, named together (§G, §N).

        "They've paid" on an accepted quotation produces two documents the
        owner never asked for by name. Both are reachable from here, and the
        sentence says which is which — a quotation that quietly grew an
        invoice beside it is the surprise this exists to prevent.
      */}
      {cameFromQuotation !== undefined && (
        <div data-testid="from-quotation" className="px-3.5 pt-3">
          <section className="rounded-2xl border border-brand/20 bg-brand-tint p-3.5">
            <p className="text-[13px] font-semibold leading-snug text-brand-ink">
              {format(strings.newReceipt.bothMade, {
                invoiceLabel: label(profile, 'invoice'),
                invoice:
                  documents.find((row) => row.id === cameFromQuotation.invoiceId)
                    ?.issuedReference ?? '',
                quotationLabel: typeInSentence(profile, 'quotation'),
                receiptLabel: typeInSentence(profile, 'receipt'),
                receipt: record.issuedReference ?? '',
              })}
            </p>
            <div className="mt-2.5 flex gap-2">
              <button
                type="button"
                onClick={() => navigate(documentPath(cameFromQuotation.invoiceId))}
                className="raised tap-scale min-h-tap flex-1 rounded-xl bg-surface px-3 text-[13px] font-semibold text-brand-ink"
              >
                {strings.savedDocument.action.openInvoice}
              </button>
              <button
                type="button"
                onClick={() => navigate(documentPath(cameFromQuotation.quotationId))}
                className="raised tap-scale min-h-tap flex-1 rounded-xl bg-surface px-3 text-[13px] font-semibold text-brand-ink"
              >
                {format(strings.convert.madeFrom, {
                  reference:
                    documents.find((row) => row.id === cameFromQuotation.quotationId)
                      ?.issuedReference ?? '',
                })}
              </button>
            </div>
          </section>
        </div>
      )}

      {billedAlso !== undefined && (
        <div data-billed-also className="px-3.5 pt-3">
          <section className="rounded-2xl border border-brand/20 bg-brand-tint p-3.5">
            <p className="text-[13px] font-semibold leading-snug text-brand-ink">
              {format(strings.newReceipt.billedAndPaid, {
                invoiceLabel: label(profile, 'invoice'),
                invoice:
                  documents.find((row) => row.id === billedAlso.invoiceId)?.issuedReference ?? '',
                owed: formatMoney(money(record.currency, billedAlso.owedMinor)),
                receiptLabel: typeInSentence(profile, 'receipt'),
                receipt: record.issuedReference ?? '',
                paid: formatMoney(money(record.currency, billedAlso.paidMinor)),
              })}
            </p>
            <button
              type="button"
              onClick={() => navigate(documentPath(billedAlso.invoiceId))}
              className="raised tap-scale mt-2.5 min-h-tap w-full rounded-xl bg-surface px-3 text-[13px] font-semibold text-brand-ink"
            >
              {strings.savedDocument.action.openInvoice}
            </button>
          </section>
        </div>
      )}

      {record.status === 'void' && record.cancelReason !== undefined && (
        <div className="px-4 pt-4">
          <p className="glass break-words rounded-2xl p-4 text-sm font-medium">{format(strings.voidIt.because, { reason: record.cancelReason })}</p>
        </div>
      )}

      {missing.length > 0 && (
        <div className="px-4 pt-4">
          <ReviewBand
            problems={missing}
            {...(arrivedWith?.keptAsDraft === true ? { lead: strings.savedDocument.keptAsDraft } : {})}
            onGoToStep={(step) => {
              rememberStep(record.id, step)
              navigate(editDocumentPath(record.id), { replace: true })
            }}
            onSetUpPayment={() =>
              navigate(settingsPath('payment'), {
                state: { returnTo: documentPath(record.id), errand: 'payment' },
              })
            }
          />
        </div>
      )}

      <div className="px-4 pt-4">
        <ActionBar actions={offered} labels={actionLabels} strings={strings} onAction={act} />
        <DownloadNote state={download.state} />
      </div>

      {goods !== null && order !== null && (order.type === 'invoice' ? record.type !== 'quotation' && record.type !== 'receipt' : goods.deliveries.length > 0) && (
        <div className="px-4 pt-4">
          <GoodsBar
            goods={goods}
            started={startedFor(documents, order.id) !== undefined}
            {...(record.id === order.id ? { onNothing: (nothing: boolean) => void actions.setNothingToDeliver(order.id, nothing) } : {})}
            // A draft waybill is the next one already: it is carried on with, above.
            {...(record.type === 'waybill' && record.status === 'draft'
              ? {}
              : { onDeliver: () => void deliver(order).catch((cause: unknown) => setConvertProblem(format(strings.deliveries.failed, { reason: String(cause) }))) })}
          />
          {convertProblem !== null && !converting && (
            <p role="alert" className="mt-2 text-xs text-status-bad">
              {convertProblem}
            </p>
          )}
        </div>
      )}

      {/*
        The document itself (§4): what it is, which design, on what paper —
        then the page.

        Composed through the SHARED composition, the same functions the
        builder's preview and the PDF writer use. A second composition here
        would be free to disagree with the one that prints, which is the drift
        Rule #5 exists to stop.
      */}
      <section className="px-4 pt-4">
        {/* `opacity`, not a colour: the ink token is what inverts in dark. */}
        <p className="mb-2 text-[10.5px] opacity-80">
          {format(strings.design.caption, {
            // The printed title, so an issued document uses its FROZEN word
            // (§D.2) and the design its own un-localised name (§H).
            type: labels.printedTitle,
            design: template.name,
            paper: strings.design.paper,
          })}
        </p>
        {/*
          Hidden from assistive tech HERE, and only here.

          This screen already presents everything the page contains, in a
          better order and with the controls attached: the header names the
          document, the status badge says where it is, the money cards carry
          the totals. Exposing the page as well means a reader hears the whole
          document a second time as a flat table, after having been told it.

          The same component stays exposed on the builder's Review step,
          because there the page IS the content — it is the last look before
          issue, and there is nothing else on that screen saying what it says.

          Safe to hide: the page has no focusable element in it, so nothing is
          being taken out of the tab order along with the words (§F).
        */}
        <div className="a4-sheet" aria-hidden="true">
          <LivePreview
            document={composable}
            templateId={design.templateId}
            composeOptions={composeOptions}
            brandColour={design.brandColour}
          />
        </div>
      </section>

      <div className="doc-actions px-4 pb-2 pt-4">
        {discarding && (
          <ConfirmSheet
            title={strings.savedDocument.deleteDraftAsk}
            why={deleteDraftWhy}
            action={strings.savedDocument.deleteDraft}
            onConfirm={() =>
              void actions
                .discardDraft(record.id)
                .then(() => navigate(listPath(record.type), { replace: true }))
            }
            onCancel={() => setDiscarding(false)}
          />
        )}

        {/*
          §G's fourth delivery action, and §E's "delivery photo asset". It is
          what settles an argument three weeks later: the stack at the gate,
          the plate number, the state the goods arrived in. It seals with the
          signature, because a photo added after the customer signed would
          change what the record says happened (§P).
        */}
        {photoOpen && deliveryPhotoUrl === undefined && (
          <Sheet label={strings.photo.title} onDismiss={() => setPhotoOpen(false)}>
            <SheetHead title={strings.photo.title} close={strings.common.cancel} onClose={() => setPhotoOpen(false)} />
            <p className="mt-0.5 mb-3 text-xs opacity-70">{strings.photo.explain}</p>
            <PhotoButton onPhoto={attachPhoto} />
          </Sheet>
        )}

        {deliveryPhotoUrl !== undefined && (
          <section
            className="glass rounded-2xl p-4"
            aria-label={strings.photo.title}
          >
            <h2 className="text-sm font-semibold">{strings.photo.title}</h2>
            <p className="mt-0.5 mb-3 text-xs opacity-70">
              {canAttachPhoto(record) ? strings.photo.explain : strings.photo.sealed}
            </p>
            {canAttachPhoto(record) ? (
              <PhotoButton
                currentUrl={deliveryPhotoUrl}
                onPhoto={attachPhoto}
              />
            ) : (
              <img
                src={deliveryPhotoUrl}
                alt={strings.photo.taken}
                className="max-h-48 w-full rounded-xl object-cover"
              />
            )}
          </section>
        )}

        {linking && canSign(record) && !signing && (
          <Sheet label={strings.publicLink.copySign} onDismiss={() => setLinking(false)}>
            <SheetHead title={strings.publicLink.copySign} close={strings.common.cancel} onClose={() => setLinking(false)} />
            <CopyLinkRow documentId={record.id} kind="sign"
              typeLabel={labels.printedTitle}
              reference={record.issuedReference ?? record.id}
              recipient={customer?.name ?? ''}
              port={port}
              onSent={() => {
                // A handed-off signing link is a handoff like any other (§M).
                const event = shareEventFor({
                  id: `pending:${record.id}`,
                  companyId: record.companyId,
                  documentId: record.id,
                  at: new Date().toISOString(),
                  result: { outcome: 'handed_off', channel: 'sheet' },
                  deviceId: deviceId(),
                })
                if (event !== null) {
                  const { id: _id, companyId: _companyId, ...rest } = event
                  void actions.recordShare(rest)
                }
              }}
            />
          </Sheet>
        )}

        {signing && (
          <SignDeliverySheet
            onClose={() => setSigning(false)}
            {...(canSign(record) && repositories.publicPages
              ? {
                  onSendLink: () => {
                    setSigning(false)
                    setLinking(true)
                  },
                }
              : {})}
            {...(signProblem === null ? {} : { error: signProblem })}
            onSign={(input) => {
              // Stored first: a document may only ever name an asset the
              // repository accepted, or the page would print a blank mark
              // and claim to be signed for (§P).
              void actions
                .storeAsset('signature', input.signature.dataUrl)
                .then((asset) => {
                  const decision = signDelivery({
                    document: record,
                    signerName: input.signerName,
                    ...(input.signerRole === undefined ? {} : { signerRole: input.signerRole }),
                    signerSignatureAssetId: asset.id,
                    at: new Date().toISOString(),
                  })
                  // ONE write. The mark, the signer, the moment and the
                  // status land together or not at all (§P).
                  return actions.signDelivery(decision.documentId, {
                    signerName: decision.signerName,
                    ...(decision.signerRole === undefined
                      ? {}
                      : { signerRole: decision.signerRole }),
                    signedAt: decision.signedAt,
                    signerSignatureAssetId: decision.signerSignatureAssetId,
                  })
                })
                .then(() => setSigning(false))
                .catch((cause: unknown) => {
                  setSignProblem(
                    format(strings.signature.failed, {
                      reason:
                        cause instanceof DeliverySignError
                          ? strings.signature.sealed
                          : cause instanceof Error
                            ? cause.message
                            : String(cause),
                    }),
                  )
                })
            }}
          />
        )}

        {/* Once signed, the evidence is the document (§P). */}
        {record.signedAt !== undefined && (
          <section
            className="rounded-2xl bg-status-good-tint p-4 text-sm text-status-good"
            aria-label={strings.signature.confirmDelivery}
          >
            <p className="font-semibold">
              {format(strings.signature.deliveredOn, { date: showDate(localDay(record.signedAt)) })}
            </p>
            <p className="mt-0.5 opacity-80">
              {format(strings.signature.signedBy, {
                name:
                  record.signerRole === undefined
                    ? (record.signerName ?? '')
                    : `${record.signerName ?? ''} · ${record.signerRole}`,
              })}
            </p>
            {signatureUrl !== undefined && (
              <img
                src={signatureUrl}
                alt={strings.signature.drawn}
                className="mt-2 max-h-16 w-auto"
              />
            )}
          </section>
        )}

        {/*
          Where this document sits in its chain, at both ends: the one that was
          replaced says so, and the replacement says what it replaces. Both are
          READ from the documents — nothing was written back onto an original
          that Rule #5 froze (§G).

          Neither is numbered: "Rev" is a word nobody should have to learn
          (owner, 26 Dec 2026). Naming the other document says it.
        */}
        {/*
          THE TWO ENDS OF A BALANCE FOLLOW-UP, each naming the other.

          An issued invoice is frozen, so what is still owed after a part
          payment is asked for on a NEW document — and without this the pair
          read as two separate charges for the same goods, to the owner
          reading their own list as much as to the customer.

          The field was stored and shown nowhere, which the declared-field
          sweep caught: "one debt asked for twice" was a claim in a comment
          and nothing a person could see.
        */}
        {billsBalanceOf !== undefined && (
          <button
            type="button"
            className="glass w-full rounded-2xl p-4 text-start text-sm"
            onClick={() => navigate(documentPath(billsBalanceOf.id))}
          >
            <span className="font-semibold">
              {format(strings.payments.billsBalanceOf, {
                reference: billsBalanceOf.issuedReference ?? '',
              })}
            </span>
            <span className="mt-0.5 block text-xs opacity-70">{strings.payments.openIt}</span>
          </button>
        )}

        {balanceBilledBy !== undefined && (
          <button
            type="button"
            className="glass w-full rounded-2xl p-4 text-start text-sm"
            onClick={() => navigate(documentPath(balanceBilledBy.id))}
          >
            <span className="font-semibold">
              {format(strings.payments.balanceBilledBy, {
                reference:
                  balanceBilledBy.issuedReference ?? strings.savedDocument.notIssuedYet,
              })}
            </span>
            <span className="mt-0.5 block text-xs opacity-70">{strings.payments.openIt}</span>
          </button>
        )}

        {newerRevision !== null && (
          <button
            type="button"
            className="w-full rounded-2xl bg-status-warn-tint p-4 text-start text-sm text-status-warn"
            onClick={() => navigate(documentPath(newerRevision.id))}
          >
            {/* NAMED, so nobody sends or pays from the wrong one (§G). */}
            <span className="font-semibold">
              {format(strings.reissue.replacedBy, {
                reference: newerRevision.issuedReference ?? '',
              })}
            </span>
            <span className="mt-0.5 block text-xs opacity-80">{strings.revision.openIt}</span>
          </button>
        )}

        {revisedFrom !== null && (
          <button
            type="button"
            className="glass w-full rounded-2xl p-4 text-start text-sm"
            onClick={() => navigate(documentPath(revisedFrom.id))}
          >
            <span className="font-semibold">
              {format(strings.revision.supersedes, {
                reference: revisedFrom.issuedReference ?? '',
              })}
            </span>
          </button>
        )}

        {/*
          §G's other route for a receipt whose payment came back: there is
          nothing left to acknowledge, so a plain cancel is the honest action.
        */}
        {record.type === 'receipt' &&
          reasonsReissueIsBlocked(record, payments) === 'payment_reversed' && (
            <p className="glass rounded-xl px-3 py-2.5 text-xs opacity-70">
              {strings.reissue.paymentReversed}
            </p>
          )}

        {reissueProblem !== null && (
          <p
            className="rounded-xl bg-status-warn-tint px-3 py-2.5 text-sm font-medium text-status-warn"
            role="alert"
          >
            {reissueProblem}
          </p>
        )}

        {/*
          §G's "copy accept link" is how a CUSTOMER answers, and that page is
          Phase 5 — it needs a deployed edge function, because a customer is
          not signed in and RLS scopes every read to a company (§P). The
          answer itself is not a Phase 5 idea: most customers say yes on the
          phone or in the shop, and Rule #3 says offline is the product. So
          the answer is recorded here, and the link becomes a second way in
          rather than the only one.

          Until this, `accepted` and `rejected` were in the lifecycle, in the
          type table, in `deriveQuotationState` and in the list of statuses a
          quotation may be converted from — and nothing could reach either.
        */}
        {linking && repositories.publicPages && answers.length > 0 && (
          <Sheet label={strings.publicLink.copyAccept} onDismiss={() => setLinking(false)}>
            <SheetHead title={strings.publicLink.copyAccept} close={strings.common.cancel} onClose={() => setLinking(false)} />
            <CopyLinkRow documentId={record.id} kind="accept"
              typeLabel={labels.printedTitle}
              reference={record.issuedReference ?? record.id}
              recipient={customer?.name ?? ''}
              port={port}
              onSent={() => {
                // A handed-off signing link is a handoff like any other (§M).
                const event = shareEventFor({
                  id: `pending:${record.id}`,
                  companyId: record.companyId,
                  documentId: record.id,
                  at: new Date().toISOString(),
                  result: { outcome: 'handed_off', channel: 'sheet' },
                  deviceId: deviceId(),
                })
                if (event !== null) {
                  const { id: _id, companyId: _companyId, ...rest } = event
                  void actions.recordShare(rest)
                }
              }}
            />
          </Sheet>
        )}

        {answering && answers.length > 0 && (
          <Sheet label={strings.answer.title} onDismiss={() => setAnswering(false)}>
            <SheetHead title={strings.answer.title} close={strings.common.cancel} onClose={() => setAnswering(false)} />
            <p className="mt-0.5 text-xs opacity-70">{strings.answer.explain}</p>
            <div className="mt-3 flex gap-2">
              {answers.map((answer) => (
                <button
                  key={answer}
                  type="button"
                  className="min-h-tap flex-1 rounded-xl border border-edge/10 bg-surface px-3 text-sm font-medium"
                  onClick={() => {
                    setAnswering(false)
                    setAnswerProblem(null)
                    let decision
                    try {
                      decision = answerQuotation(record, answer)
                    } catch (cause) {
                      setAnswerProblem(
                        format(strings.answer.failed, {
                          reason: cause instanceof Error ? cause.message : String(cause),
                        }),
                      )
                      return
                    }
                    // The same transition every other status move goes
                    // through, so the lifecycle table stays the one authority
                    // on what may follow what (§P revalidates against it).
                    void actions
                      .transition(decision.documentId, decision.to)
                      .catch((cause: unknown) => {
                        setAnswerProblem(
                          format(strings.answer.failed, {
                            reason: cause instanceof Error ? cause.message : String(cause),
                          }),
                        )
                      })
                  }}
                >
                  {answer === 'accepted' ? strings.answer.accepted : strings.answer.rejected}
                </button>
              ))}
            </div>
          </Sheet>
        )}

        {recordedAnswer !== null && (
          <p className="glass rounded-2xl px-4 py-3 text-xs opacity-70">
            {format(strings.answer.recorded, {
              answer: strings.statuses[recordedAnswer] ?? recordedAnswer,
            })}
          </p>
        )}

        {answerProblem !== null && (
          <p
            className="rounded-xl bg-status-warn-tint px-3 py-2.5 text-sm font-medium text-status-warn"
            role="alert"
          >
            {answerProblem}
          </p>
        )}

        {revisionProblem !== null && (
          <p
            className="rounded-xl bg-status-warn-tint px-3 py-2.5 text-sm font-medium text-status-warn"
            role="alert"
          >
            {revisionProblem}
          </p>
        )}

        {/*
          "Turn this into something else" used to sit here — the same act as
          the Convert pill above, under a second name. §G asks for four
          actions; two wordings for one of them is how four became nine.
        */}

        {converting && (
          <ConvertSheet
            document={record}
            // One quotation can go out on many trips, so there is always a next one.
            existing={madeFromThis.invoice === undefined ? {} : { invoice: madeFromThis.invoice }}
            without={goods?.outstandingMilli === 0 ? ['waybill'] : []}
            priced={billFrom !== record}
            onClose={() => setConverting(false)}
            onOpen={(documentId) => {
              setConverting(false)
              navigate(documentPath(documentId))
            }}
            {...(convertProblem === null ? {} : { error: convertProblem })}
            onConvert={(to) => {
              if (to === 'waybill') {
                void deliver(record).catch((cause: unknown) => setConvertProblem(format(strings.deliveries.failed, { reason: String(cause) })))
                return
              }
              let converted
              try {
                converted = convertDocument(billFrom, {
                  to,
                  on: today,
                  cancelled: conversionsOf(documents, billFrom.id).filter((made) => made.type === to && made.status === 'void').length,
                })
              } catch (cause) {
                setConvertProblem(
                  format(strings.convert.failed, {
                    reason: cause instanceof ConvertError ? cause.message : String(cause),
                  }),
                )
                return
              }

              void actions
                .createDraftWithKey(
                  {
                    type: converted.draft.type,
                    status: 'draft',
                    currency: converted.draft.currency,
                    lineItems: converted.draft.lineItems,
                    totalMinor: 0,
                    convertedFromId: converted.convertedFromId,
                    ...(converted.draft.customerId === undefined
                      ? {}
                      : { customerId: converted.draft.customerId }),
                    ...(converted.draft.issueDate === undefined
                      ? {}
                      : { issueDate: converted.draft.issueDate }),
                  },
                  // Derived, so a retry is the same document (§M).
                  converted.idempotencyKey,
                )
                .then((created) => {
                  setConverting(false)
                  // Straight into the builder: it is a draft, and §G says
                  // nothing is issued without being looked at.
                  navigate(editDocumentPath(created.id))
                })
                .catch((cause: unknown) =>
                  setConvertProblem(
                    format(strings.convert.failed, { reason: String(cause) }),
                  ),
                )
            }}
          />
        )}


        {reissuing && (
          <Sheet label={a.voidAndReissue} onDismiss={() => setReissuing(false)}>
            <SheetHead title={a.voidAndReissue} close={strings.common.close} onClose={() => setReissuing(false)} />
            <SayWhy reference={record.issuedReference ?? ''} action={a.voidAndReissue} onConfirm={reissueReceipt} />
          </Sheet>
        )}

        {voiding && (
          <VoidSheet
            document={voidable}
            reference={record.issuedReference ?? ''}
            payments={payments}
            creditNotes={mineCredits}
            {...(voidProblem === null ? {} : { error: voidProblem })}
            onClose={() => setVoiding(false)}
            onCreditInstead={() => {
              setVoiding(false)
              setCreditProblem(null)
              setCrediting(true)
            }}
            onVoid={(reason) => {
              /*
               * A bill for the balance after a SECOND payment replaced the one
               * that payment was made on. Cancelling it by hand would send the
               * debt home without that payment, asking for money already paid.
               */
              const earlier = payments.some((payment) =>
                payment.allocations.some((allocation) =>
                  documents.some(
                    (row) =>
                      row.id === allocation.invoiceId &&
                      row.id !== record.id &&
                      record.billsBalanceOfId !== undefined &&
                      row.billsBalanceOfId === record.billsBalanceOfId,
                  ),
                ),
              )
              if (earlier) {
                setVoidProblem(strings.payments.undoInstead)
                return
              }
              let decision
              try {
                decision = voidDocument({
                  document: voidable,
                  payments,
                  at: new Date().toISOString(),
                })
              } catch (cause) {
                setVoidProblem(
                  format(strings.voidIt.failed, {
                    reason: cause instanceof VoidError ? cause.message : String(cause),
                  }),
                )
                return
              }

              // Only the status moves. The reference, the frozen labels and the
              // totals stay exactly as they were issued (§M).
              return actions
                .transition(decision.documentId, decision.to, reason)
                .then(() => setVoiding(false))
                .catch((cause: unknown) =>
                  setVoidProblem(format(strings.voidIt.failed, { reason: String(cause) })),
                )
            }}
          />
        )}

        {crediting && isInvoice && (
          <CreditNoteSheet
            invoiceId={record.id}
            invoiceReference={record.issuedReference ?? record.id}
            invoiceTotal={total}
            existing={mineCredits}
            {...(creditProblem === null ? {} : { error: creditProblem })}
            onClose={() => setCrediting(false)}
            onIssue={({ amount, reason }) => {
              let note
              try {
                note = issueCreditNote({
                  // The repository mints the real id; this only keys the write.
                  id: `pending:${record.id}`,
                  companyId: record.companyId,
                  invoiceId: record.id,
                  invoiceStatus: record.status,
                  invoiceReference: record.issuedReference,
                  invoiceTotal: total,
                  amount,
                  reason,
                  issuedAt: new Date().toISOString(),
                  existing: mineCredits,
                  /*
                   * ITS OWN SERIES, never the invoice's (§M).
                   *
                   * This read the company's INVOICE prefix and fell back to
                   * 'CRN'. §M's uniqueness is per series, and credit notes
                   * are a different table — so an owner who renamed their
                   * invoices to "SV" in Settings got credit notes numbered
                   * SV-0001 too, and a credit note could print the exact
                   * reference an invoice already carries. Two different
                   * documents, the same number, and no constraint anywhere
                   * that would catch it.
                   *
                   * Not made configurable: §M gives credit notes no prefix
                   * of their own, Settings offers one per document type, and
                   * a credit note is not a document type. Rule #1 says the
                   * smallest thing that works.
                   */
                  prefix: 'CRN',
                  /*
                   * ONE PAST THE HIGHEST, not one past the count (§M).
                   *
                   * A credit note's reference is frozen at issue like a
                   * document's and carries the same unique constraint, so the
                   * count had the same hole: remove one of five and the sixth
                   * is offered the fifth's number.
                   */
                  sequence: nextSequence(creditNotes.map((note) => note.reference)),
                  fromReservedBlock: false,
                  deviceId: deviceId(),
                })
              } catch (cause) {
                setCreditProblem(
                  format(strings.credits.failed, {
                    reason: cause instanceof CreditNoteError ? cause.message : String(cause),
                  }),
                )
                return
              }

              const { id: _id, companyId: _companyId, ...rest } = note
              void actions
                .issueCreditNote(rest, `credit:${record.id}:${note.reference}`)
                .then(() => setCrediting(false))
                .catch((cause: unknown) =>
                  setCreditProblem(format(strings.credits.failed, { reason: String(cause) })),
                )
            }}
          />
        )}

        <ChainCard of={record} />

        {sharing && (
          <ShareSheet
            port={port}
            text={shareText}
            makeFile={makeFile}
            sharedCount={timesShared}
            {...(latestShare === null ? {} : { lastSharedAt: showDate(localDay(latestShare.at)) })}
            onClose={() => setSharing(false)}
            onResult={(result) => {
              const event = shareEventFor({
                // The repository mints the real id; this one only keys the write.
                id: `pending:${record.id}`,
                companyId: record.companyId,
                documentId: record.id,
                at: new Date().toISOString(),
                result,
                deviceId: deviceId(),
              })
              // §T's happy moment, and the only one in the app: an invoice
              // made, signed and out. The MOMENT is reported; whether to ask
              // is decided by the host, which knows the three things this
              // screen does not — demo, leaving, and whether the platform has
              // a review API at all.
              review.report(
                result.outcome === 'handed_off' ? 'share_handed_off' : 'share_failed',
              )

              // `unavailable` produces no event: nothing was attempted, so
              // there is nothing that happened to record (§M).
              if (event !== null) {
                const { id: _id, companyId: _companyId, ...rest } = event
                void actions.recordShare(rest)
              }
            }}
          />
        )}

        {isInvoice && record.status !== 'draft' && (
          <>
            {/*
              THE SPLIT, when the balance has moved to a follow-up.

              The bar would say "₦50,000 paid of ₦145,000 · ₦95,000 left" —
              true of this document in isolation and misleading in every other
              way, because the ₦95,000 is not being asked for here any more.
              Neither "Paid" nor "Part paid" is the word either: one claims
              money that did not arrive, the other leaves something to chase
              on a document that is not chasing it.
            */}
            {live !== undefined ? (
              <div className="glass rounded-2xl p-4" data-balance-split>
                <p className="text-sm font-semibold">
                  {format(strings.payments.splitReceived, {
                    amount: formatMoney(
                      paidSoFar(record.id, total, payments, mineCredits).paid,
                    ),
                  })}
                </p>
                <p className="mt-0.5 text-sm">
                  {format(strings.payments.splitBilledOn, {
                    amount: formatMoney(
                      paidSoFar(record.id, total, payments, mineCredits).left,
                    ),
                    reference: live.issuedReference ?? strings.savedDocument.notIssuedYet,
                  })}
                </p>
              </div>
            ) : (
              <PaidSoFarBar bar={paidSoFar(record.id, total, payments, mineCredits)} />
            )}

            {billProblem !== null && (
              <p role="alert" className="text-[12px] leading-relaxed text-status-bad">
                {billProblem}
              </p>
            )}

            {/*
              WHAT THE PAYMENT JUST MADE (§K, §V).

              Two documents were created and issued without another tap, so
              the owner is told which two and can open either. Without this
              the app would quietly mint and number paperwork nobody saw —
              and a receipt the customer is owed would sit unnoticed.
            */}
            {isSavingPayment && (
              <p role="status" className="glass rounded-2xl p-3.5 text-[12.5px] font-semibold">
                {strings.payments.savingPayment}
              </p>
            )}
            {settled !== null && (
              <div
                className="glass space-y-2 rounded-2xl p-3.5"
                role="status"
                data-settlement
              >
                <p className="text-[12.5px] font-semibold">{strings.payments.settledMade}</p>
                {settled.receiptId === null ? (
                  <p className="text-[12px] opacity-70">{format(strings.payments.makingReceipt, { label: typeInSentence(profile, 'receipt') })}</p>
                ) : (
                <button
                  type="button"
                  className="glass-pill min-h-tap w-full rounded-full px-4 text-[12.5px] font-semibold text-brand-ink"
                  onClick={() => navigate(documentPath(settled.receiptId ?? ''))}
                >
                  {format(strings.payments.settledReceipt, {
                    reference:
                      documents.find((row) => row.id === settled.receiptId)?.issuedReference ?? '',
                  })}
                </button>
                )}
                {settled.balanceId !== null && (
                  <button
                    type="button"
                    className="glass-pill min-h-tap w-full rounded-full px-4 text-[12.5px] font-semibold text-brand-ink"
                    onClick={() => navigate(documentPath(settled.balanceId as string))}
                  >
                    {format(strings.payments.settledBalance, {
                      reference:
                        documents.find((row) => row.id === settled.balanceId)?.issuedReference ??
                        '',
                    })}
                  </button>
                )}
              </div>
            )}
            {settlementProblem !== null && (
              <p role="alert" className="text-[12px] leading-relaxed text-status-bad">
                {settlementProblem}
              </p>
            )}

            {effectivePayments(mine).length > 0 && (
              <BuilderCard
                title={strings.payments.title}
                icon="cash"
                ink={TYPE_PALETTE[record.type].ink}
              >
                <PaymentList
                payments={mine}
                reference={record.issuedReference ?? ''}
                {...(!isOwner ? {} : { onUndo: (payment: Payment, reason: string) => {
                  setSettlementProblem(null)
                  setSettled(null)
                  // The money first, as when it was taken: the papers describe it.
                  void (async () => {
                    // Its papers may still be on their way, and they are undone with it.
                    await making.current
                    const now = actions.now()
                    const plan = planUndo(payment, now.documents, now.payments)
                    if (plan.kind === 'blocked') {
                      const reference = now.documents.find((row) => row.id === plan.by)?.issuedReference ?? ''
                      setSettlementProblem(format(strings.payments.undoLater, { reference }))
                      return
                    }
                    setSettled(null)
                    await actions.reversePayment(payment.id, reason)
                    for (const id of plan.discard) await actions.discardDraft(id, true)
                    for (const id of plan.cancel) await actions.transition(id, 'void', reason)
                  })().catch((cause: unknown) =>
                    setSettlementProblem(
                      format(strings.payments.undoFailed, {
                        reason: cause instanceof Error ? cause.message : String(cause),
                      }),
                    ),
                  )
                } })}
                onReceipt={(payment) => {
                  // §G: "originals are never altered; links persist". The link
                  // lives on the receipt (`paymentId`), so a second tap finds
                  // the one that exists instead of minting more evidence for
                  // one event.
                  const existing = receiptForPayment(documents, payment.id)
                  if (existing !== null) {
                    navigate(documentPath(existing.id))
                    return
                  }
                  void actions
                    .createDraftWithKey(
                      receiptRecordFor({
                        payment,
                        description: format(strings.newReceipt.lineAgainst, {
                          label: typeInSentence(profile, 'invoice'),
                          reference: record.issuedReference ?? '',
                        }),
                        linkedInvoiceId: record.id,
                      }),
                      receiptKeyFor(payment.id),
                    )
                    .then((created) => navigate(editDocumentPath(created.id)))
                }}
              />

              </BuilderCard>
            )}

            {paying && (
              <RecordPaymentSheet
                prefill={prefillAmount(record.id, total, payments, mineCredits)}
                onClose={() => setPaying(false)}
                onRecord={(input) => {
                  if (record.customerId === undefined) return
                  /*
                   * ONE ACT, TWO DOCUMENTS (§K, §V).
                   *
                   * The money lands, and the receipt and the balance invoice
                   * follow it without another tap. It used to take three
                   * gestures — record, then a button for the receipt, then a
                   * third for the balance — and the last two were easy to
                   * forget, so a customer who paid half got no evidence and no
                   * bill for the rest.
                   *
                   * THE PAYMENT IS WRITTEN FIRST, always. The money is the fact
                   * and the documents describe it: if the app dies between
                   * them the ledger is still right, because Outstanding is
                   * computed from payments and the original still carries the
                   * debt while no live follow-up exists. Pressing again is
                   * idempotent on both keys (§M). The other order would leave
                   * a receipt for money nothing had recorded.
                   */
                  // Closed half way, the money would be in and its papers never made.
                  const held = `payment/${record.id}`
                  holdOpen(held, true)
                  making.current = settleAndBill({
                    input,
                    customerId: record.customerId,
                  }).catch((cause: unknown) => {
                    setSavingPayment(false)
                    setSettlementProblem(format(strings.payments.notSaved, { reason: cause instanceof Error ? cause.message : String(cause) }))
                  }).finally(() => holdOpen(held, false))
                }}
              />
            )}

            {tone !== null && outstanding.minor > 0 && (
              <Sheet label={strings.chase.title} onDismiss={() => setTone(null)}>
                <SheetHead title={strings.chase.title} close={strings.common.cancel} onClose={() => setTone(null)} />
                  <div className="mt-3 flex gap-2">
                    {(['softer', 'firmer'] as const).map((option) => (
                      <button
                        key={option}
                        type="button"
                        aria-pressed={tone === option}
                        className={`min-h-tap flex-1 rounded-full border text-sm font-medium ${
                          tone === option ? 'border-transparent bg-brand text-white' : 'border-edge/10 bg-surface'
                        }`}
                        onClick={() => setTone(option)}
                      >
                        {option === 'softer' ? strings.chase.softer : strings.chase.firmer}
                      </button>
                    ))}
                  </div>
                  {chase !== null && (
                    <>
                      <pre className="mt-3 whitespace-pre-wrap rounded-xl bg-ink/[0.04] p-3 text-xs">
                        {chase.text}
                      </pre>
                      <p className="mt-2 text-[11px] opacity-70">{strings.chase.nothingSendsUnseen}</p>
                      <SendText
                        port={port}
                        text={{ title: strings.chase.title, body: chase.text }}
                        whatsApp={internationalDigits(customer?.phone, company?.localeRegion ?? '')}
                      />
                    </>
                  )}
              </Sheet>
            )}

            {/*
              The schedule comes from the STORE, not from this screen.

              It lived in a `useState` here, written nowhere: switching Repeat
              on and navigating away switched it off again, and §L4's whole
              catch-up engine — idempotent keys, bounded missed periods —
              was reachable from nothing.
            */}
            {recurrence !== null && recurrence.endedOn === undefined && !repeating && repeat}
            {repeating && (
              <Sheet label={strings.recurring.repeat} onDismiss={() => setRepeating(false)}>
                <SheetHead title={strings.recurring.repeat} close={strings.common.cancel} onClose={() => setRepeating(false)} />
                {repeat}
              </Sheet>
            )}
          </>
        )}

        {/*
          The statement lived here as a full-width button. It is a CUSTOMER
          action — every invoice against every payment for a period — and it
          belongs on the customer, not on one delivery that happens to name
          them. It is still reachable from the contact page (§G).
        */}
      </div>
    </div>
  )
}

/**
 * §G's copy-link actions (§P, §Q Phase 5).
 *
 * The link opens a page on the web, so unlike everything else in this app it
 * cannot work offline — §Q says so directly: "Copy-link actions disabled with
 * a 'needs internet' note until synced." That note is now TRUE, where before
 * the page did not exist and saying "needs internet" would have been a lie.
 *
 * The token is shown once and never stored (§P); only its hash is kept, so
 * there is nothing here to copy a second time. Copying again mints a fresh
 * link and kills the old one, which is also how an owner revokes one sent to
 * the wrong number.
 */

function CopyLinkRow({
  documentId,
  kind,
  typeLabel,
  reference,
  recipient,
  port,
  onSent,
}: {
  documentId: string
  kind: 'accept' | 'sign'
  typeLabel: string
  reference: string
  recipient: string
  port: SharePort
  onSent: () => void
}) {
  const { strings } = useCompany()
  const { actions } = useAppData()
  const [copied, setCopied] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const online = typeof navigator === 'undefined' ? true : navigator.onLine

  if (!online) {
    return (
      <p className="text-center text-[11px] opacity-70">
        {strings.publicLink.needsInternet}
      </p>
    )
  }

  return (
    <div className="space-y-1">
      <button
        type="button"
        className="min-h-tap w-full rounded-xl border border-edge/10 bg-surface px-4 text-sm font-medium"
        onClick={() => {
          setProblem(null)
          void actions
            .mintPublicLink(documentId, kind, window.location.origin)
            .then(async (url) => {
              setCopied(url)
              await navigator.clipboard?.writeText(url).catch(() => undefined)
            })
            .catch((cause: unknown) => {
              setProblem(
                format(strings.publicLink.mintFailed, {
                  reason: cause instanceof Error ? cause.message : String(cause),
                }),
              )
            })
        }}
      >
        {kind === 'accept' ? strings.publicLink.copyAccept : strings.publicLink.copySign}
      </button>

      {/*
        The link opens a SHEET rather than printing as a bare line under the
        button. It used to be minted, copied and shown as a URL with nothing
        saying what it was — and with no way to SEND it, when sending is the
        whole point and copying is the fallback for a platform with no share
        sheet.
      */}
      {copied !== null && (
        <SigningLinkSheet
          typeLabel={typeLabel}
          reference={reference}
          recipient={recipient}
          url={copied}
          port={port}
          onSent={onSent}
          onClose={() => setCopied(null)}
        />
      )}

      {problem !== null && (
        <p className="text-center text-[11px] text-status-warn" role="alert">
          {problem}
        </p>
      )}
    </div>
  )
}
