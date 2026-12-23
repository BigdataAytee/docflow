/**
 * WHETHER A PAGE WAS READ, said wherever the page is shown.
 *
 * A page with no words is not one thing. Nothing written on it, a reader that
 * stopped, a kind of file nothing here opens: each is a different sentence,
 * and only one of them is worth trying again. A page that WAS read says
 * nothing, so these are only ever seen when a search could miss something.
 */

import { useCompany } from '../../app/context'
import { useProgress } from '../../app/intake/live'
import { format } from '../../domain/locale/data/strings'
import type { UiStrings } from '../../domain/locale/data/strings'
import { readingOf, type PageReading, type RequestPage, type RequestRecord } from '../../domain/requests/types'

const WORST: readonly PageReading[] = ['failed', 'locked', 'unreadable', 'waiting', 'blank']

/** The one most worth knowing about, or undefined when every page was read. */
export function unreadOf(request: RequestRecord): PageReading | undefined {
  const states = request.pages.map(readingOf)
  return WORST.find((state) => states.includes(state))
}

const shortOf = (strings: UiStrings, state: PageReading): string =>
  ({
    waiting: strings.requests.readingNext,
    failed: strings.requests.notRead,
    locked: strings.requests.fileLockedShort,
    unreadable: strings.requests.fileUnreadableShort,
    blank: strings.requests.noWords,
  })[state]

/** "Reading… 45%", or that its turn has not come. Never a picture of waiting. */
const useReadingLine = (pageId: string): { said: string; percent: number | undefined } => {
  const { strings } = useCompany()
  const fraction = useProgress(pageId)
  const percent = fraction === undefined ? undefined : Math.round(fraction * 100)
  return {
    percent,
    said: percent === undefined ? strings.requests.readingNext : format(strings.requests.readingPart, { percent: String(percent) }),
  }
}

function ReadingShort({ pageId }: { readonly pageId: string }) {
  const { said } = useReadingLine(pageId)
  return <span className="rounded-full border border-edge/10 px-2 py-0.5 text-[11px] font-semibold tabular-nums">{said}</span>
}

function ReadingBar({ pageId }: { readonly pageId: string }) {
  const { strings } = useCompany()
  const { said, percent } = useReadingLine(pageId)
  return (
    <div className="mt-1 text-xs font-medium">
      <p className="tabular-nums">{said}</p>
      <div
        role="progressbar"
        aria-label={strings.requests.reading}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuetext={said}
        {...(percent === undefined ? {} : { 'aria-valuenow': percent })}
        className="recessed mt-1 h-1.5 overflow-hidden rounded-full"
      >
        <div className="h-full rounded-full bg-brand" style={{ width: `${percent ?? 0}%` }} />
      </div>
    </div>
  )
}

/** On a row of the list: a few words, coloured only when something is wrong. */
export function UnreadBadge({ request }: { readonly request: RequestRecord }) {
  const { strings } = useCompany()
  const state = unreadOf(request)
  if (state === undefined) return null
  if (state === 'waiting') {
    const page = request.pages.find((held) => readingOf(held) === 'waiting')
    return page === undefined ? null : <ReadingShort pageId={page.id} />
  }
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
  onRetry,
}: {
  readonly page: RequestPage
  readonly onRetry: () => void
}) {
  const { strings } = useCompany()
  const s = strings.requests
  const state = readingOf(page)
  if (state === 'read') return null
  if (state === 'waiting') return <ReadingBar pageId={page.id} />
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
