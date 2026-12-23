/**
 * WHETHER A PAGE WAS READ, said wherever the page is shown.
 *
 * A page with no words is not one thing. Nothing written on it, a reader that
 * stopped, a kind of file nothing here opens: each is a different sentence,
 * and only one of them is worth trying again. A page that WAS read says
 * nothing, so these are only ever seen when a search could miss something.
 */

import { useCompany } from '../../app/context'
import type { UiStrings } from '../../domain/locale/data/strings'
import { readingOf, type PageReading, type RequestPage, type RequestRecord } from '../../domain/requests/types'

const WORST: readonly PageReading[] = ['failed', 'locked', 'unreadable', 'blank']

/** The one most worth knowing about, or undefined when every page was read. */
export function unreadOf(request: RequestRecord): PageReading | undefined {
  const states = request.pages.map(readingOf)
  return WORST.find((state) => states.includes(state))
}

const shortOf = (strings: UiStrings, state: PageReading): string =>
  ({
    failed: strings.requests.notRead,
    locked: strings.requests.fileLockedShort,
    unreadable: strings.requests.fileUnreadableShort,
    blank: strings.requests.noWords,
  })[state]

/** On a row of the list: a few words, coloured only when something is wrong. */
export function UnreadBadge({ request }: { readonly request: RequestRecord }) {
  const { strings } = useCompany()
  const state = unreadOf(request)
  if (state === undefined) return null
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
        state === 'blank' ? 'border border-edge/10' : 'bg-status-warn-tint text-status-warn'
      }`}
    >
      {shortOf(strings, state)}
    </span>
  )
}

/** Under a page: what happened, and the way to try again where there is one. */
export function ReadingNote({
  page,
  busy,
  onRetry,
}: {
  readonly page: RequestPage
  readonly busy: boolean
  readonly onRetry: () => void
}) {
  const { strings } = useCompany()
  const s = strings.requests
  if (busy) {
    return (
      <p role="status" className="mt-1 text-xs font-medium">
        {s.reading}
      </p>
    )
  }
  const state = readingOf(page)
  if (state === 'read') return null
  const said = { failed: s.notReadBody, blank: s.noWordsBody, locked: s.fileLocked, unreadable: s.fileUnreadable }[state]
  const again = (state === 'failed' || state === 'blank') && (page.assetId ?? page.file?.assetId) !== undefined
  return (
    <div className="mt-1 text-xs [overflow-wrap:anywhere]">
      <p className={state === 'blank' ? 'opacity-70' : 'font-medium text-status-warn'}>{said}</p>
      {again && (
        <button type="button" onClick={onRetry} className="min-h-tap font-semibold text-brand-ink underline">
          {s.readAgain}
        </button>
      )}
    </div>
  )
}
