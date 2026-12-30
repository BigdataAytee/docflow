/**
 * THE ENQUIRY LIST (the owner's decision of 22 Dec 2026).
 *
 * A GALLERY. Somebody looking for an enquiry remembers what the email looked
 * like, so every row leads with its first page — or, for one that was pasted,
 * its first words — and the tiles view is nothing else. Tapping the picture
 * opens the PICTURE; the words beside it open the details.
 *
 * What makes the pile workable:
 *
 *  · NEWEST FIRST, and only that. Sorting by deadline and by customer were
 *    two more rows of chips on a list that is a dump box; what is urgent says
 *    so on its own row, and a customer is found by typing their name.
 *  · FILTERING to what has not been answered — the same set the Home badge
 *    counts, so the two can never disagree.
 *  · SEARCH ACROSS EVERY PAGE'S TEXT, which is the heart of the feature. A
 *    trader remembers a part number, not a request number: typing
 *    `32A66-10101` finds the enquiry whose SCREENSHOT contains it, not merely
 *    the ones whose fields do.
 *
 * Ships with everything §C asks of a screen: a skeleton while loading, a
 * distinct empty state for "none yet" and for "nothing matched", an accessible
 * name on every control, and no spinner or blank frame at any point.
 */

import { memo, useDeferredValue, useEffect, useMemo, useState } from 'react'

import { useCompany } from '../../app/context'
import { EmptyState, Icon, SkeletonList, StatusBadge, useDrawn } from '../../ui'
import { format } from '../../domain/locale/data/strings'
import { statusOf, urgencyOf, type LinkedQuotation } from '../../domain/requests/status'
import type { RequestRecord } from '../../domain/requests/types'
import { matchRequest, readyToSearch, type Hit } from './match'
import { PageViewer } from './PageViewer'
import { fullPage, previewOf, type ImageOf } from './preview'
import { Thumb } from './Thumb'
import { UnreadBadge, unreadOf } from './Reading'
import { Why } from './Why'
import { isSheet } from './SheetTable'
import { keepRequestView, readRequestView, type RequestView } from './viewMode'
import { nextStep, type Quoting } from './nextStep'
import { titleOf } from '../../domain/requests/title'
import { toCall } from './details'

export type RequestFilter = 'all' | 'not_quoted' | 'quoted'

/** A request, and why a search found it. */
interface Found {
  readonly request: RequestRecord
  readonly hit: Hit | null
}

/** Which of the two is being looked at. They are one list with other words on it. */
export type RequestTab = 'requests' | 'orders'

export interface RequestListProps {
  readonly tab?: RequestTab
  readonly onTab?: (tab: RequestTab) => void
  /** A request says it has an order, and an order what it is for. Absent, nothing is said. */
  readonly linkOf?: (record: RequestRecord) => { readonly label: string; readonly good: boolean; readonly who?: string | undefined; readonly todo?: string | undefined } | undefined
  readonly requests: readonly RequestRecord[] | null
  /** Null when they could not be read: then nothing is called quoted, or not. */
  readonly quotations: readonly LinkedQuotation[] | null
  /** Resolved names, so a row says who asked rather than an id. */
  readonly nameOf: (customerId: string | undefined) => string | undefined
  readonly imageOf: ImageOf
  readonly today: string
  /** With what was searched for, so the request can point at it too. */
  readonly onOpen: (request: RequestRecord, find: string) => void
  readonly onAdd: () => void
  /** Absent while a quotation cannot be made. */
  readonly onQuote?: (request: RequestRecord) => void
  readonly onOpenQuotation: (quotationId: string) => void
}

export function RequestList({
  tab = 'requests',
  onTab,
  linkOf,
  requests,
  quotations,
  nameOf,
  imageOf,
  today,
  onOpen,
  onAdd,
  onQuote,
  onOpenQuotation,
}: RequestListProps) {
  const { strings, profile } = useCompany()
  const orders = tab === 'orders'
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<RequestFilter>('all')
  const [view, setView] = useState<RequestView>(readRequestView)
  const [opened, setViewing] = useState<Found | null>(null)
  // As it is NOW: its pages may still be being drawn and read while it is open.
  const viewing = opened === null ? null : { ...opened, request: requests?.find(({ id }) => id === opened.request.id) ?? opened.request }
  // The letters go in at once; the list follows a moment behind them.
  const typed = useDeferredValue(query).trim()

  /* Made ready while nothing else is happening, a few at a time. */
  useEffect(() => {
    if (requests === null) return
    let at = 0
    let next: ReturnType<typeof setTimeout>
    const some = (): void => {
      const until = performance.now() + 8
      for (let one = requests[at]; one !== undefined && performance.now() < until; one = requests[at]) {
        readyToSearch(one, nameOf(one.customerId))
        at += 1
      }
      if (at < requests.length) next = setTimeout(some, 20)
    }
    next = setTimeout(some, 200)
    return () => clearTimeout(next)
  }, [requests, nameOf])

  const visible = useMemo(() => {
    if (requests === null) return null

    const byFilter = requests.filter((request) => {
      if (filter === 'all' || quotations === null) return true
      return statusOf(request, quotations) === filter
    })

    /*
     * EVERY WORD ON EVERY PAGE, and why each one matched (`match.ts`). Each
     * page is folded once and kept, so a keystroke compares strings the phone
     * already holds: no network, and nothing to wait for.
     */
    return byFilter
      .flatMap((request): Found[] => {
        if (typed === '') return [{ request, hit: null }]
        const hit = matchRequest(request, typed, nameOf(request.customerId))
        return hit === null ? [] : [{ request, hit }]
      })
      .sort(
        (a, b) =>
          b.request.receivedAt.localeCompare(a.request.receivedAt) ||
          b.request.number.localeCompare(a.request.number),
      )
  }, [requests, quotations, filter, typed, nameOf])

  const [missed, reading, poor] = useMemo(() => {
    const states = (requests ?? []).map(unreadOf)
    const waiting = states.filter((state) => state === 'waiting').length
    const poor = states.filter((state) => state === 'poor').length
    return [states.filter((state) => (state ?? 'blank') !== 'blank').length - waiting - poor, waiting, poor]
  }, [requests])

  const filters: readonly { id: RequestFilter; label: string }[] = [
    { id: 'all', label: strings.requests.filterAll },
    { id: 'not_quoted', label: strings.requests.filterNotQuoted },
    { id: 'quoted', label: strings.requests.filterQuoted },
  ]

  const views = [
    { id: 'gallery', label: strings.requests.viewGallery, icon: 'list' },
    { id: 'tiles', label: strings.requests.viewTiles, icon: 'grid' },
  ] as const

  return (
    /*
     * THE BOTTOM PADDING IS NOT DECORATION.
     *
     * §G's floating nav is `fixed` and its pill takes pointer events, so the
     * last ~4rem of every nav screen is COVERED. The walk found it the first
     * time this screen had a button down there: Playwright reported the nav
     * "intercepts pointer events", which is precisely what a thumb finds.
     */
    <section className="px-4 py-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))]">
      {/*
        `opacity-70`, not 60. At 60 this eyebrow measured 3.89:1 against the
        page and the contrast sweep refused it — §F's floor is AA for every
        word, and an eyebrow is a word.
      */}
      <p className="text-[11px] font-semibold tracking-wide opacity-70">
        {orders ? strings.requests.ordersEyebrow : strings.requests.eyebrow}
      </p>
      {/*
        WRAPS, because at 32px root text the title and the button together are
        wider than the phone — the large-text sweep measured the sideways
        scroll the first time this screen had both. `min-w-0` on the heading
        for the reason §G's tiles learned: a flex item defaults to
        `min-width: auto`, so the long word holds the row open and the wrap
        never happens.
      */}
      <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
        <h1 className="min-w-0 text-xl font-bold [overflow-wrap:anywhere]">
          {orders ? strings.requests.ordersTitle : strings.requests.title}
        </h1>
        <button
          type="button"
          onClick={onAdd}
          className="raised tap-scale min-h-tap rounded-full bg-gradient-to-b from-brand-light to-brand px-4 text-sm font-semibold text-white [overflow-wrap:anywhere]"
        >
          {orders ? strings.requests.ordersAdd : strings.requests.add}
        </button>
      </div>

      {onTab !== undefined && (
        <div role="tablist" aria-label={strings.requests.tabs} className="recessed mt-3 flex gap-1 rounded-full p-1">
          {([['requests', strings.requests.tabRequests], ['orders', strings.requests.tabOrders]] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => onTab(id)}
              className={`min-h-tap flex-1 rounded-full px-3 text-sm font-semibold ${tab === id ? 'bg-brand text-white' : ''}`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      <input
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={strings.requests.searchIn}
        aria-label={strings.requests.searchIn}
        className="recessed mt-3 min-h-tap w-full rounded-lg px-4 text-sm"
      />

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <div
          className="flex flex-wrap gap-2"
          role="group"
          // "Show", not "All": the transcript read `group: All` beside a button
          // also called All, which tells a listener nothing about the group.
          aria-label={strings.requests.show}
        >
          {(quotations === null ? [] : filters).map((option) => (
            <button
              key={option.id}
              type="button"
              aria-pressed={filter === option.id}
              onClick={() => setFilter(option.id)}
              className={`rounded-full px-3 py-1.5 text-xs font-medium ${
                filter === option.id ? 'bg-brand text-white' : 'border border-edge/10 bg-surface'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
        <div className="flex gap-1" role="group" aria-label={strings.requests.view}>
          {views.map((option) => (
            <button
              key={option.id}
              type="button"
              aria-pressed={view === option.id}
              aria-label={option.label}
              onClick={() => {
                setView(option.id)
                keepRequestView(option.id)
              }}
              className={`flex min-h-tap min-w-[2.75rem] items-center justify-center rounded-full ${
                view === option.id ? 'bg-brand text-white' : 'border border-edge/10 bg-surface'
              }`}
            >
              <Icon name={option.icon} size={1.1} />
            </button>
          ))}
        </div>
      </div>

      {/* A search cannot find what nobody read, so it does not pretend to have looked. */}
      {query.trim() !== '' && missed > 0 && (
        <p role="status" className="mt-3 text-xs text-status-warn">
          {format(strings.requests.searchMissed, { count: String(missed) })}
        </p>
      )}
      {query.trim() !== '' && reading > 0 && (
        <p role="status" className="mt-3 text-xs">
          {format(strings.requests.searchReading, { count: String(reading) })}
        </p>
      )}

      {query.trim() !== '' && poor > 0 && (
        <p role="status" className="mt-3 text-xs">
          {format(strings.requests.searchPoor, { count: String(poor) })}
        </p>
      )}

      <div className="mt-4">
        {visible === null && <SkeletonList rows={3} label={strings.common.loading} />}

        {visible !== null && visible.length === 0 && (requests?.length ?? 0) === 0 && (
          <EmptyState title={orders ? strings.requests.ordersNone : strings.requests.none} body={orders ? strings.requests.ordersNoneBody : strings.requests.noneBody} />
        )}

        {visible !== null && visible.length === 0 && (requests?.length ?? 0) > 0 && (
          <EmptyState title={strings.requests.noMatch} body={orders ? strings.requests.ordersNoneBody : strings.requests.noneBody} />
        )}

        {visible !== null && visible.length > 0 && (
          <Rows
            found={visible}
            quotations={quotations}
            nameOf={nameOf}
            imageOf={imageOf}
            today={today}
            orders={orders}
            linkOf={linkOf}
            typed={typed}
            view={view}
            shows={`${filter}·${typed}`}
            onOpen={onOpen}
            onView={setViewing}
            onQuote={onQuote}
            onOpenQuotation={onOpenQuotation}
          />
        )}
      </div>

      {viewing !== null && (
        <PageViewer
          count={viewing.request.pages.length}
          pageAt={(index) => {
            const page = viewing.request.pages[index]
            return page === undefined
              ? undefined
              : fullPage(page, imageOf, strings.requests.pageMissing, strings.requests.fileUnnamed)
          }}
          title={titleOf(viewing.request)}
          start={viewing.hit?.page ?? 0}
          find={query.trim()}
          onClose={() => setViewing(null)}
          onDetails={() => onOpen(viewing.request, query.trim())}
          next={nextStep(viewing.request, { quotations, onQuote, onOpenQuotation }, strings, profile)}
        />
      )}
    </section>
  )
}

/**
 * The rows themselves, apart from the box they are searched with: typing
 * redraws the box, and these only when what they show has changed.
 */
const Rows = memo(function Rows({
  found,
  quotations,
  nameOf,
  imageOf,
  today,
  orders,
  linkOf,
  typed,
  view,
  shows,
  onOpen,
  onView,
  onQuote,
  onOpenQuotation,
}: Pick<RequestListProps, 'quotations' | 'nameOf' | 'imageOf' | 'today' | 'onOpen' | 'onOpenQuotation'> & Quoting & {
  readonly orders: boolean
  readonly linkOf: RequestListProps['linkOf']
  readonly found: readonly Found[]
  readonly typed: string
  readonly view: RequestView
  /** What the list is narrowed to: another list starts from its top. */
  readonly shows: string
  readonly onView: (found: Found) => void
}) {
  const { showDate, strings, profile } = useCompany()
  const { count, end } = useDrawn(found.length, orders ? 'orders' : 'requests', shows === 'all·' ? '' : shows)
  const drawn = found.slice(0, count)

  const linked = (request: RequestRecord) => {
    const link = linkOf?.(request)
    return link === undefined ? null : (
      <>
        <StatusBadge status={link.good ? 'quoted' : 'not_quoted'} tone={link.good ? 'good' : 'info'} label={link.label} />
        {link.todo !== undefined && <StatusBadge status="not_quoted" tone="warn" label={link.todo} />}
      </>
    )
  }

  /** The picture itself, in either view. A tap on it opens the picture. */
  const face = (request: RequestRecord, hit: Hit | null, who: string, frame: string) => {
    const next = nextStep(request, { quotations, onQuote, onOpenQuotation }, strings, profile)
    return (
      <div className={`shrink-0 ${frame.includes('w-full') ? '' : frame.includes('w-44') ? 'w-44' : 'w-28'}`}>
        <button
          type="button"
          onClick={() => (request.pages.length === 0 ? onOpen(request, typed) : onView({ request, hit }))}
          aria-label={`${format(strings.requests.pagesOf, { number: titleOf(request) })} · ${who}`}
          className="tap-scale block w-full rounded-lg"
        >
          <Thumb
            preview={previewOf(request, imageOf, strings.requests.pageMissing, strings.requests.fileUnnamed)}
            count={request.pages.length}
            className={frame}
          />
        </button>
        {next !== undefined && (
          <button
            type="button"
            onClick={next.go}
            aria-label={`${next.label} · ${titleOf(request)}`}
            className={`tap-scale mt-1 min-h-tap w-full rounded-lg px-1 text-[11px] font-semibold leading-tight ${next.make ? 'bg-brand text-white' : 'border border-edge/10 bg-surface'}`}
          >
            {next.label}
          </button>
        )}
      </div>
    )
  }

  return (
    <>
      {view === 'tiles' ? (
        <ul className="grid grid-cols-3 gap-2">
          {drawn.map(({ request, hit }) => (
            <li key={request.id} className="row-lazy">
              {face(
                request,
                hit,
                nameOf(request.customerId) || request.buyerName || linkOf?.(request)?.who || strings.requests.buyerUnknown,
                'aspect-[3/4] w-full',
              )}
              {hit !== null && <Why hit={hit} />}
              <UnreadBadge request={request} />
              {linked(request)}
            </li>
          ))}
        </ul>
      ) : (
        <ul className="space-y-3">
          {drawn.map(({ request, hit }) => {
            const quoted = quotations !== null && statusOf(request, quotations) === 'quoted'
            const urgency = orders ? 'none' : urgencyOf(request, today)
            // `||`: a detail cleared by hand is an empty string, and blank too.
            const who =
              nameOf(request.customerId) || request.buyerName || linkOf?.(request)?.who || strings.requests.buyerUnknown
            return (
              <li key={request.id} className="row-lazy raised flex flex-wrap gap-3 rounded-2xl bg-surface p-2">
                {/* A sheet is wider than it is tall, and is to be read. */}
                {face(request, hit, who, request.pages[0] !== undefined && isSheet(request.pages[0]) ? 'h-36 w-44' : 'h-36 w-28')}
                <button
                  type="button"
                  onClick={() => onOpen(request, typed)}
                  // A floor in rem: at double-size text the words drop under
                  // the picture instead of being squeezed off the side.
                  className="flex min-w-[8rem] flex-1 flex-col items-start gap-1 py-1 text-start"
                >
                  <span className="max-w-full font-semibold tabular-nums [overflow-wrap:anywhere]">{titleOf(request)}</span>
                  <span className="max-w-full truncate text-sm">{who}</span>
                  {!orders && titleOf(request) !== request.number ? (
                    <span className="text-xs opacity-70 tabular-nums">{request.number}</span>
                  ) : toCall(request)?.found === undefined ? null : (
                    <span className="max-w-full text-xs font-semibold text-brand-ink [overflow-wrap:anywhere]">
                      {format(strings.requests.callToSay, { name: toCall(request)?.found ?? '' })}
                    </span>
                  )}
                  <span className="text-xs opacity-70 tabular-nums">
                    {strings.requests.received} {showDate(request.receivedAt)}
                  </span>
                  {request.deadlineAt ? (
                    <span className="text-xs opacity-70 tabular-nums">
                      {strings.requests.deadline} {showDate(request.deadlineAt)}
                    </span>
                  ) : null}
                  {hit !== null && <Why hit={hit} />}
                  <span className="mt-auto flex flex-wrap gap-1">
                    {quotations !== null && (
                      <StatusBadge
                        status={quoted ? 'quoted' : 'not_quoted'}
                        tone={quoted ? 'good' : 'info'}
                        label={quoted ? strings.requests.quoted : strings.requests.notQuoted}
                      />
                    )}
                    {linked(request)}
                    <UnreadBadge request={request} />
                    {urgency !== 'none' && (
                      <StatusBadge
                        status={urgency === 'passed' ? 'overdue' : 'due_soon'}
                        tone={urgency === 'passed' ? 'bad' : 'warn'}
                        label={
                          urgency === 'passed'
                            ? strings.requests.overdue
                            : strings.requests.dueSoon
                        }
                      />
                    )}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
      <div ref={end} />
    </>
  )
})
