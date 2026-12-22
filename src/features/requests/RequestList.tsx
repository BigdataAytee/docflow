/**
 * THE ENQUIRY LIST (the owner's decision of 22 Dec 2026).
 *
 * Three things make a pile of screenshots into something somebody can work
 * from, and all three are here:
 *
 *  · SORTING, by when it came in, by when the customer needs it, or by who
 *    asked. The deadline sort is the one that earns its place: it is the
 *    question a trader asks on a Monday.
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

import { useMemo, useState } from 'react'

import { useCompany } from '../../app/context'
import { EmptyState, SkeletonList, StatusBadge } from '../../ui'
import { format } from '../../domain/locale/data/strings'
import { statusOf, urgencyOf, type LinkedQuotation } from '../../domain/requests/status'
import type { RequestRecord } from '../../domain/requests/types'
import { search } from '../search'
import { requestEntries } from './index'

export type RequestSort = 'received' | 'deadline' | 'customer'
export type RequestFilter = 'all' | 'not_quoted' | 'quoted'

export interface RequestListProps {
  readonly requests: readonly RequestRecord[] | null
  readonly quotations: readonly LinkedQuotation[]
  /** Resolved names, so the customer sort reads as a person rather than an id. */
  readonly nameOf: (customerId: string | undefined) => string | undefined
  readonly today: string
  readonly onOpen: (request: RequestRecord) => void
  readonly onAdd: () => void
}

export function RequestList({
  requests,
  quotations,
  nameOf,
  today,
  onOpen,
  onAdd,
}: RequestListProps) {
  const { strings } = useCompany()
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<RequestSort>('received')
  const [filter, setFilter] = useState<RequestFilter>('all')

  /*
   * THE INDEX, built once per change of the records — §L10's rule, and the
   * reason searching inside a page's text stays usable offline: the OCR is
   * tokenised when the list is built, not scanned on every keystroke.
   */
  const index = useMemo(() => requestEntries(requests ?? []), [requests])

  const visible = useMemo(() => {
    if (requests === null) return null

    const byFilter = requests.filter((request) => {
      if (filter === 'all') return true
      return statusOf(request, quotations) === filter
    })

    const q = query.trim()
    const matched =
      q === ''
        ? byFilter
        : (() => {
            const hits = new Set(search(index, q, 200).map((entry) => entry.id))
            return byFilter.filter((request) => hits.has(request.id))
          })()

    const sorted = [...matched]
    sorted.sort((a, b) => {
      if (sort === 'deadline') {
        // An enquiry with no deadline sorts LAST rather than first: a blank is
        // not urgent, and sorting blanks to the top would bury what is.
        const left = a.deadlineAt ?? '9999-12-31'
        const right = b.deadlineAt ?? '9999-12-31'
        return left.localeCompare(right) || b.receivedAt.localeCompare(a.receivedAt)
      }
      if (sort === 'customer') {
        const left = (nameOf(a.customerId) ?? a.buyerName ?? '').toLocaleLowerCase()
        const right = (nameOf(b.customerId) ?? b.buyerName ?? '').toLocaleLowerCase()
        return left.localeCompare(right) || b.receivedAt.localeCompare(a.receivedAt)
      }
      return b.receivedAt.localeCompare(a.receivedAt) || b.number.localeCompare(a.number)
    })
    return sorted
  }, [requests, quotations, filter, query, index, sort, nameOf])

  const sorts: readonly { id: RequestSort; label: string }[] = [
    { id: 'received', label: strings.requests.sortReceived },
    { id: 'deadline', label: strings.requests.sortDeadline },
    { id: 'customer', label: strings.requests.sortCustomer },
  ]
  const filters: readonly { id: RequestFilter; label: string }[] = [
    { id: 'all', label: strings.requests.filterAll },
    { id: 'not_quoted', label: strings.requests.filterNotQuoted },
    { id: 'quoted', label: strings.requests.filterQuoted },
  ]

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
        {strings.requests.eyebrow}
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
          {strings.requests.title}
        </h1>
        <button
          type="button"
          onClick={onAdd}
          className="raised tap-scale min-h-tap rounded-full bg-gradient-to-b from-brand-light to-brand px-4 text-sm font-semibold text-white [overflow-wrap:anywhere]"
        >
          {strings.requests.add}
        </button>
      </div>

      <input
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={strings.requests.searchIn}
        aria-label={strings.requests.searchIn}
        className="recessed mt-3 min-h-tap w-full rounded-lg px-4 text-sm"
      />

      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={strings.requests.sortBy}>
        {sorts.map((option) => (
          <button
            key={option.id}
            type="button"
            aria-pressed={sort === option.id}
            onClick={() => setSort(option.id)}
            className={`rounded-full px-3 py-1.5 text-xs font-medium ${
              sort === option.id ? 'bg-brand text-white' : 'border border-edge/10 bg-surface'
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>

      <div
        className="mt-2 flex flex-wrap gap-2"
        role="group"
        // "Show", not "All": the transcript read `group: All` beside a button
        // also called All, which tells a listener nothing about the group.
        aria-label={strings.requests.show}
      >
        {filters.map((option) => (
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

      <div className="mt-4">
        {visible === null && <SkeletonList rows={3} label={strings.common.loading} />}

        {visible !== null && visible.length === 0 && (requests?.length ?? 0) === 0 && (
          <EmptyState title={strings.requests.none} body={strings.requests.noneBody} />
        )}

        {visible !== null && visible.length === 0 && (requests?.length ?? 0) > 0 && (
          <EmptyState title={strings.requests.noMatch} body={strings.requests.noneBody} />
        )}

        {visible !== null && visible.length > 0 && (
          <>
            <p className="mb-2 text-xs opacity-70">{strings.requests.openHint}</p>
            <ul className="space-y-2">
              {visible.map((request) => {
                const quoted = statusOf(request, quotations) === 'quoted'
                const urgency = urgencyOf(request, today)
                const who = nameOf(request.customerId) ?? request.buyerName
                return (
                  <li key={request.id}>
                    <button
                      type="button"
                      onClick={() => onOpen(request)}
                      className="raised tap-scale flex w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-surface p-3 text-start"
                    >
                      <span className="font-semibold tabular-nums">{request.number}</span>
                      <StatusBadge
                        status={quoted ? 'quoted' : 'not_quoted'}
                        tone={quoted ? 'good' : 'info'}
                        label={quoted ? strings.requests.quoted : strings.requests.notQuoted}
                      />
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
                      <span className="ms-auto text-xs opacity-70 tabular-nums">
                        {request.deadlineAt ?? request.receivedAt}
                      </span>
                      <span className="w-full truncate text-sm">
                        {who ?? strings.requests.buyerUnknown}
                        {request.buyerReference === undefined
                          ? ''
                          : ` · ${request.buyerReference}`}
                      </span>
                      {request.lineItems.length > 0 && (
                        <span className="w-full truncate text-xs opacity-70">
                          {/* ITEMS, not requests. The walk read "3 requests"
                              under "What they asked for", because the list and
                              the sheet both reached for the nearest count
                              string rather than the right one. */}
                          {format(strings.requests.itemCount, {
                            count: String(request.lineItems.length),
                          })}
                        </span>
                      )}
                    </button>
                  </li>
                )
              })}
            </ul>
          </>
        )}
      </div>
    </section>
  )
}
