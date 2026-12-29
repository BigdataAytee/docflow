/**
 * Home, wired (§G).
 *
 * The screen component owns the layout; this owns the arithmetic's inputs. It
 * hands `Home` figures that came from `src/features/home/stats`, so the two
 * stat cards on screen are the ones the property tests bind.
 *
 * The search field is §G's "one field across customers, numbers, amounts and
 * item names, matching both current and frozen labels". The index is built
 * from this device's own records and rebuilt only when those records or the
 * region change — §L10 calls it built-once, searched-many, and a keystroke
 * must not re-resolve a label.
 */

import { useOnline } from '../useOnline'
import { useWaiting } from '../nearby'
import { useDeferredValue, useEffect, useMemo, useState } from 'react'

import { useSessionActions } from '../session-context'
import { SignOutSheet } from '../../features/auth/SignOutSheet'
import { useNavigate } from 'react-router-dom'

import { useCompany } from '../context'
import { type Part, useAppData } from '../store'
import { PartlyUnavailable, lacking, paymentsKnown } from '../Unavailable'
import { useAssistant } from '../assistant/connect'
import { AssistantButton } from '../../features/assistant/AssistantButton'
import {
  ASSISTANT,
  DELIVERIES,
  REQUESTS,
  customerPath,
  documentPath,
  listPath,
  newDocumentPath,
  requestPath,
  settingsPath,
} from '../paths'
import { untreatedCount } from '../../domain/requests/status'
import { Home } from '../../features/home/Home'
import { needsAttention, outstandingByCurrency, receivedThisMonth } from '../../features/home/stats'
import { SearchResults } from '../../features/search/SearchResults'
import { search, type IndexEntry } from '../../features/search'
import { together } from '../../domain/requests/order'
import { matchRequest } from '../../features/requests/match'
import { format } from '../../domain/locale/data/strings'
import { useJobs } from '../useJobs'
import { JobsCard } from '../JobsCard'
import { useSearchIndex } from '../useSearchIndex'
import { formatMoney } from '../../features/customers/formatMoney'
import {
  checklist,
  shouldShowChecklist,
  type ChecklistItemId,
} from '../../features/onboarding/checklist'
import { realOnly } from '../../features/onboarding/sample'
import { SkeletonList } from '../../ui'
import type { DocumentType } from '../../domain/documents/types'
import {
  customerNames,
  displayStatus,
  dueDates,
  statDocuments,
  shownTotalOf,
} from '../derive'
import { awaitingDelivery, goodsOf } from '../../domain/deliveries/ledger'
import { todayIso } from '../../domain/dates/calendar'
import { CaptureSheet, type CaptureKind } from '../../features/capture/CaptureSheet'
import { capturePorts } from '../../features/capture/ports'

export function HomeScreen({ now = new Date() }: { now?: Date }) {
  const { strings } = useCompany()
  const online = useOnline()
  const waiting = useWaiting()
  const data = useAppData()
  const { company, customers, documents, creditNotes, assets, requests, orders, caughtUpSkipped, loading, missing } = data
  const payments = paymentsKnown(data)
  const lost = (...parts: readonly Part[]): boolean => lacking(data, parts).length > 0
  const noDocuments = lost('documents')
  const navigate = useNavigate()

  // Resolved the same way `SettingsScreen` does it — one source, so the
  // holder on Home and the one in Settings cannot disagree.
  const logoUrl = assets.find((asset) => asset.id === company?.logoAssetId)?.dataUrl

  const [query, setQuery] = useState('')
  /*
   * §18: "short, DISMISSIBLE". Kept on the device rather than the record —
   * hiding a nudge is a preference about this screen, not a fact about the
   * business, and syncing it would hide the checklist on a colleague's phone
   * because somebody else had finished reading it.
   */
  const [checklistHidden, setChecklistHidden] = useState(
    () => {
      // Where storage is refused this throws, and took the whole app with it.
      try {
        return globalThis.localStorage?.getItem('docflow.checklistHidden') === '1'
      } catch {
        return false
      }
    },
  )
  /** §N's line, shown only once a capture control has actually been pressed. */
  /*
   * WHICH CAPTURE IS OPEN, if any (§N).
   *
   * The ports are built once and held, rather than per render: the speech
   * port owns an in-flight recogniser session, and a fresh object each render
   * would give `stop()` a different port from the one that is listening.
   */
  const [capturing, setCapturing] = useState<CaptureKind | null>(null)
  const [ports] = useState(capturePorts)
  /** No microphone button in a browser that could not use one. */
  const [canHear, setCanHear] = useState(false)
  const assistant = useAssistant()
  useEffect(() => {
    void ports.speech.availability().then((answer) => setCanHear(answer.ok))
  }, [ports])
  const [signingOut, setSigningOut] = useState(false)
  const session = useSessionActions()
  // Typing stays responsive on a large account: the field updates now, the
  // results catch up (§L10 — performance is invisible).
  const deferredQuery = useDeferredValue(query)

  // The local day, not the UTC one. This feeds `needsAttention`, and an
  // invoice reading as overdue five hours early every evening is the bug
  // that idiom was quietly causing west of Greenwich.
  const today = todayIso(now)

  const stats = useMemo(() => statDocuments(documents), [documents])
  const due = useMemo(() => dueDates(documents), [documents])

  const counts = useMemo(() => {
    const tally: Record<DocumentType, number> = { invoice: 0, quotation: 0, receipt: 0, waybill: 0 }
    for (const document of documents) tally[document.type] += 1
    return tally
  }, [documents])

  const names = useMemo(() => customerNames(customers), [customers])
  // The same answer the list behind it is drawn from.
  const awaiting = useMemo(() => awaitingDelivery(documents).length, [documents])

  const index = useSearchIndex(names)
  const { jobs } = useJobs()

  const results = useMemo(() => search(index, deferredQuery), [index, deferredQuery])

  /** The second line on a result row: who it is for, and where it stands. */
  const detailOf = (entry: IndexEntry): string | undefined => {
    if (entry.kind === 'request') {
      const request = together({ requests, orders }).find((row) => row.id === entry.id)
      if (request === undefined) return undefined
      const name = request.customerId === undefined ? undefined : names.get(request.customerId)
      const hit = matchRequest(request, deferredQuery, name)
      if (hit === null) return undefined
      const { before, match, after } = hit.excerpt
      const where =
        hit.page === undefined
          ? ''
          : `${format(strings.requests.onPage, { n: String(hit.page + 1) })} `
      return `${where}${before}${match}${after}`
    }
    if (entry.kind !== 'document') return undefined
    const document = documents.find((row) => row.id === entry.id)
    if (document === undefined) return undefined

    const status = displayStatus(document, payments, today, creditNotes, documents)
    const name = document.customerId === undefined ? undefined : names.get(document.customerId)
    // What the row in the list says: a draft is worth its lines, not zero.
    const shown = shownTotalOf(document)
    const amount = shown === null ? undefined : formatMoney(shown)

    // An order with goods still owed says so, whatever was searched for.
    const goods = goodsOf(documents, document)
    const gone = goods?.order.id === document.id && goods.outstandingMilli > 0 ? strings.deliveries.states[goods.state] : undefined

    return [name, strings.statuses[status] ?? status, gone, amount].filter((part) => part !== undefined).join(' · ')
  }

  /*
   * The two or three rows that want doing, named.
   *
   * `needsAttention` decides WHICH records qualify — dates against a ledger,
   * and nothing else. Saying what each one is called takes the document list,
   * the customer names and the active language, which is why it happens here
   * and not in the pure function (§G).
   */
  const attention = useMemo(
    () =>
      // Everything looks unpaid when nobody knows what was paid.
      needsAttention(payments === null ? stats.filter(({ type }) => type !== 'invoice') : stats, payments ?? [], due, today).map((item) => {
        const document = documents.find((row) => row.id === item.documentId)
        if (document === undefined) return item

        const customer =
          document.customerId === undefined ? undefined : names.get(document.customerId)
        const amount =
          item.amount === undefined
            ? undefined
            : format(strings.payments.amountLeft, { amount: formatMoney(item.amount) })

        const detail = [customer, amount].filter((part) => part !== undefined).join(' · ')

        return {
          ...item,
          // A draft has no issued reference yet, and inventing one here would
          // put a number on screen that no PDF will ever carry (§M).
          ...(document.issuedReference === undefined || document.issuedReference === null
            ? {}
            : { reference: document.issuedReference }),
          ...(detail === '' ? {} : { detail }),
        }
      }),
    [stats, payments, due, today, documents, names, strings],
  )

  if (loading) {
    return (
      <div className="px-4 py-6">
        <SkeletonList rows={4} label={strings.common.loading} />
      </div>
    )
  }

  const searching = query.trim() !== ''

  /*
   * Every row is DERIVED from the state it describes (§R), so completing a
   * step anywhere in the app ticks it here with nothing to keep in sync.
   * Sample records deliberately do not count towards the first document.
   */
  const setupState = {
    companyName: company?.name ?? '',
    region: company?.localeRegion ?? '',
    hasLogo: company?.logoAssetId !== undefined,
    enabledPaymentMethodCount: company?.enabledPaymentMethods.length ?? 0,
    // `realOnly`, not a hand-rolled filter: §R makes excluding samples a
    // property of the record with one way in, so a sample can never tick
    // "complete your first document".
    realDocumentCount: realOnly(documents).length,
    dismissed: checklistHidden,
  }

  const hideChecklist = () => {
    setChecklistHidden(true)
    try {
      globalThis.localStorage?.setItem('docflow.checklistHidden', '1')
    } catch {
      // Private browsing, or blocked site data. The card stays hidden for
      // this session either way; it is a preference, not a record.
    }
  }

  const startTask = (id: ChecklistItemId) => {
    if (id === 'business_details') navigate(settingsPath('company'))
    else if (id === 'logo') navigate(settingsPath('company'))
    else if (id === 'payment') navigate(settingsPath('payment'))
    else navigate(newDocumentPath('invoice'))
  }

  return (
    <>
      <Home
      businessName={company?.name ?? ''}
      userName=""
      /*
       * The logo an owner actually set (§G, §E).
       *
       * This said "no `logoUrl` yet, and deliberately none invented: nothing
       * in the app resolves an asset to something an `<img>` can load until
       * the local asset store lands". The store landed — `SettingsScreen`
       * resolves it in one line, and has for a while — so the comment was
       * describing a state of the world that had stopped being true, and an
       * owner who uploaded a logo saw it in Settings and nowhere else.
       *
       * A stale comment is worse than none: it reads as a decision, so the
       * next person leaves it alone.
       */
      {...(logoUrl === undefined ? {} : { logoUrl })}
      // §G's logo holder is a way INTO Settings, not an ornament: "tap to add
      // your logo" has to be tappable or it is an instruction with nowhere to
      // follow it.
      onAddLogo={() => navigate(settingsPath('company'))}
      // §N: a capability that is not installed says so. Never a toast
      // claiming work that did not happen.
      /*
        Offered only when there is an account to leave.
        `useSessionActions` is null on the demo backend, which has no session
        — a control offering to sign out of nothing would be a lie, and the
        spread is how the prop stays absent rather than being a no-op.
      */
      {...(session === null ? {} : { onLogOut: () => setSigningOut(true) })}
      {...(canHear ? { onVoice: () => setCapturing('speak') } : {})}
      onScan={() => setCapturing('scan')}
      {...(caughtUpSkipped.length === 0 ? {} : { repeatsSkipped: caughtUpSkipped })}
      {...(!lost('company', 'documents') && shouldShowChecklist(setupState)
        ? {
            setup: {
              items: checklist(setupState),
              onStart: startTask,
              onGuide: () => navigate(settingsPath('company')),
              onHide: hideChecklist,
            },
          }
        : {})}
      now={now}
      online={online}
      pendingCount={waiting.pending}
      failedCount={waiting.failed.length}
      updating={data.asOf !== null}
      outstanding={payments === null || noDocuments ? null : outstandingByCurrency(stats, payments, creditNotes)}
      // The calendar DAY, so the month boundary is the company's own (§V).
      received={lost('payments') ? null : receivedThisMonth(data.payments, today)}
      counts={noDocuments ? null : counts}
      notice={<PartlyUnavailable parts={missing.filter((part) => part !== 'recurrences')} />}
      jobs={jobs === null || jobs.length === 0 ? null : <JobsCard jobs={jobs} />}
      attention={attention}
      onOpenType={(type) => navigate(listPath(type))}
      /*
       * THE BADGE COUNTS WHAT IS WAITING, derived from the same function the
       * list's filter uses — so the number on Home and the rows behind it are
       * one answer, not two that drift (the status is never stored).
       */
      untreatedRequests={
        lost('requests', 'documents')
          ? null
          : untreatedCount(
              requests,
              documents.filter((document) => document.type === 'quotation'),
            )
      }
      onOpenRequests={() => navigate(REQUESTS)}
      awaiting={noDocuments ? null : awaiting}
      onOpenAwaiting={() => navigate(DELIVERIES)}
      onOpenDocument={(id) => navigate(documentPath(id))}
      onSearch={setQuery}
      searchQuery={query}
      {...(searching
        ? {
            results: (
              <SearchResults
                query={query}
                results={results}
                detailOf={detailOf}
                onOpenDocument={(id) => navigate(documentPath(id))}
                onOpenCustomer={(id) => navigate(customerPath(id))}
                onOpenItem={() => navigate(settingsPath('items'))}
                onOpenRequest={(id) => navigate(requestPath(id), { state: { find: query.trim() } })}
                onSuggest={setQuery}
                onClear={() => setQuery('')}
              />
            ),
          }
        : {})}
      />

      {/*
        SPEAKING OR PHOTOGRAPHING A DOCUMENT (§N).

        The sheet owns the whole journey — capture, extract, review — and
        hands back only a CONFIRMED result. Nothing it produces reaches a
        record until somebody has looked at the list and pressed the button,
        which is §N's rule and the reason the confirm lives in there rather
        than here.
      */}
      {capturing !== null && (
        <CaptureSheet
          kind={capturing}
          ports={ports}
          currency={company?.currency ?? 'NGN'}
          customers={customers}
          onClose={() => setCapturing(null)}
          onConfirmed={(result) => {
            setCapturing(null)
            /*
             * A DRAFT, IN THE BUILDER, with the lines already in it.
             *
             * Not an issued document: §N stops short of that on purpose, and
             * the builder is where a person chooses the customer, the dates
             * and the design. The spoken type wins when one was named —
             * "delivery note for Okoro" makes a waybill (§D.5) — and an
             * invoice is the default when nothing said otherwise.
             *
             * TOTALS ARE NOT CARRIED. The lines carry quantities and unit
             * prices and `computeTotals` does the arithmetic, like every
             * other path (Rule #3).
             */
            navigate(newDocumentPath(result.type ?? 'invoice'), {
              state: {
                capturedItems: result.items,
                ...(result.customerName === undefined
                  ? {}
                  : { capturedCustomerName: result.customerName }),
                /*
                 * A PICTURE NOTHING COULD READ, carried rather than dropped
                 * (§N).
                 *
                 * The gallery entry point only earns its place if the picture
                 * survives the trip: a chooser that shows a file and then
                 * forgets it is the dead control §N keeps out, with an extra
                 * tap on top. It lands on the draft's first line, where the
                 * words get typed beside it.
                 */
                ...(result.photoDataUrl === undefined
                  ? {}
                  : { capturedPhotoDataUrl: result.photoDataUrl }),
              },
            })
          }}
        />
      )}

      {assistant.shown && <AssistantButton onOpen={() => navigate(ASSISTANT)} />}

      {signingOut && session !== null && (
        <SignOutSheet
          onConfirm={() => {
            // The sheet closes either way: `AccountGate` swaps the whole tree
            // for the sign-in screen when the session goes, and a sheet left
            // open behind that would be a modal over a page nobody is on.
            setSigningOut(false)
            void session.signOut()
          }}
          onCancel={() => setSigningOut(false)}
        />
      )}
    </>
  )
}
