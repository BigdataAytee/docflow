/**
 * WHETHER A PAGE WAS READ, said wherever the page is shown.
 *
 * A page with no words is not one thing. Nothing written on it, a reader that
 * stopped, a kind of file nothing here opens: each is a different sentence,
 * and only one of them is worth trying again. A page that WAS read says
 * nothing, so these are only ever seen when a search could miss something.
 */

import { useEffect, useRef, useState } from 'react'

import { useCompany } from '../../app/context'
import { LANDED, useProgress } from '../../app/intake/live'
import { format } from '../../domain/locale/data/strings'
import type { UiStrings } from '../../domain/locale/data/strings'
import { readingOf, type PageReading, type RequestPage, type RequestRecord } from '../../domain/requests/types'

const WORST: readonly PageReading[] = ['failed', 'locked', 'unreadable', 'waiting', 'poor', 'blank']

/** The one most worth knowing about, or undefined when every page was read. */
export function unreadOf(request: RequestRecord): PageReading | undefined {
  const states = request.pages.map(readingOf)
  return WORST.find((state) => states.includes(state))
}

/** Whether the picture gave its details, or is about to: then its small print is nobody's problem. */
export const understood = (page: RequestPage): boolean =>
  page.details?.state === 'waiting' || page.details?.state === 'offered' || page.details?.state === 'settled'

/** Kept, and nothing went wrong: said plainly, never in the colour of a fault. */
const calm = (state: PageReading): boolean => state === 'blank' || state === 'poor'

const shortOf = (strings: UiStrings, state: PageReading): string =>
  ({
    waiting: strings.requests.readingNext,
    failed: strings.requests.notRead,
    locked: strings.requests.fileLockedShort,
    unreadable: strings.requests.fileUnreadableShort,
    poor: strings.requests.poor,
    blank: strings.requests.noWords,
  })[state]

/** "Reading… 45%", or that its turn has not come. Never a picture of waiting. */
const useReadingLine = (pageId: string): { said: string; percent: number | undefined } => {
  const { strings } = useCompany()
  const fraction = useProgress(pageId)
  const percent = fraction === undefined ? undefined : Math.round(fraction * 100)
  return {
    percent,
    said:
      fraction === undefined || percent === undefined
        ? strings.requests.readingNext
        : fraction <= LANDED
          ? strings.requests.opening
          : format(strings.requests.readingPart, { percent: String(percent) }),
  }
}

function ReadingShort({ pageId }: { readonly pageId: string }) {
  const { said } = useReadingLine(pageId)
  return <span className="rounded-full border border-edge/10 px-2 py-0.5 text-[11px] font-semibold tabular-nums">{said}</span>
}

/** Between one step and the next the bar stands still, and the app has not. */
export const Moving = () => (
  <div aria-hidden className="absolute inset-y-0 start-0 w-1/3 rounded-full bg-brand-light/50 motion-safe:animate-header-sheen motion-reduce:hidden" />
)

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
        className="recessed relative mt-1 h-1.5 overflow-hidden rounded-full"
      >
        <div className="h-full rounded-full bg-brand" style={{ width: `${percent ?? 0}%` }} />
        <Moving />
      </div>
    </div>
  )
}

/** On a row of the list: a few words, coloured only when something is wrong. */
export function UnreadBadge({ request }: { readonly request: RequestRecord }) {
  const { strings } = useCompany()
  if (request.pages.some((page) => page.details?.state === 'offered')) {
    return <span className="rounded-full border border-edge/10 px-2 py-0.5 text-[11px] font-semibold">{strings.requests.offerShort}</span>
  }
  const state = unreadOf(request)
  if (state === undefined || (calm(state) && request.pages.every((page) => readingOf(page) !== state || understood(page)))) return null
  if (state === 'waiting') {
    const page = request.pages.find((held) => readingOf(held) === 'waiting')
    return page === undefined ? null : <ReadingShort pageId={page.id} />
  }
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
        calm(state) ? 'border border-edge/10' : 'bg-status-warn-tint text-status-warn'
      }`}
    >
      {shortOf(strings, state)}
    </span>
  )
}

/**
 * WHAT THE PAGE SAYS, in somebody's own words.
 *
 * Saved when the box is left as well as when it is finished with, so a phone
 * put down half-way through a note has kept what was typed.
 */
function TypeIn({ page, onType, onClose }: { readonly page: RequestPage; readonly onType: (text: string) => void; readonly onClose: () => void }) {
  const { strings } = useCompany()
  const s = strings.requests
  const [text, setText] = useState(page.typed ?? '')
  const saved = useRef(page.typed ?? '')
  const box = useRef<HTMLTextAreaElement>(null)
  // After whatever was open has closed and handed its own place back.
  useEffect(() => box.current?.focus(), [])
  const save = (): void => {
    if (text.trim() === saved.current) return
    saved.current = text.trim()
    onType(text)
  }
  return (
    <div className="mt-1">
      <label className="block text-xs font-medium">
        {s.typeInLabel}
        <textarea
          ref={box}
          rows={4}
          value={text}
          placeholder={s.typeInHint}
          onChange={(event) => setText(event.target.value)}
          onBlur={save}
          className="recessed mt-1 block w-full rounded-lg px-3 py-2 text-sm font-normal"
        />
      </label>
      <button
        type="button"
        // The box keeps the cursor until this has been pressed: leaving it saves
        // too, and what moved then would slide the button from under the finger.
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => {
          save()
          onClose()
        }}
        className={MAIN}
      >
        {s.typeInSave}
      </button>
    </div>
  )
}

const MAIN =
  'raised tap-scale mt-2 min-h-tap w-full rounded-full bg-gradient-to-b from-brand-light to-brand px-4 text-sm font-semibold text-white [overflow-wrap:anywhere]'

export interface ReadingNoteProps {
  readonly page: RequestPage
  readonly onRetry: () => void
  readonly onType: (text: string) => void
  /** Whether what it says is being typed in now. */
  readonly typing: boolean
  readonly onTyping: (typing: boolean) => void
}

/** Under a page: what happened, and what can be done about it. */
export function ReadingNote({ page, onRetry, onType, typing, onTyping }: ReadingNoteProps) {
  const { strings } = useCompany()
  const s = strings.requests
  const state = readingOf(page)
  if (typing) return <TypeIn page={page} onType={onType} onClose={() => onTyping(false)} />
  // Nobody has to wait for it: what they know can go in now.
  if (state === 'waiting') {
    return (
      <>
        <ReadingBar pageId={page.id} />
        <button type="button" onClick={() => onTyping(true)} className="min-h-tap text-xs font-semibold text-brand-ink underline">
          {(page.typed ?? '') === '' ? s.typeIn : s.typedChange}
        </button>
      </>
    )
  }
  if ((page.typed ?? '') !== '') {
    return (
      <div className="mt-1 text-xs [overflow-wrap:anywhere]">
        <p className="opacity-70">{s.typedIn}</p>
        <p className="whitespace-pre-line text-sm">{page.typed}</p>
        <button type="button" onClick={() => onTyping(true)} className="min-h-tap font-semibold text-brand-ink underline">
          {s.typedChange}
        </button>
      </div>
    )
  }
  if (state === 'read' || (calm(state) && understood(page))) return null
  const kept = (page.assetId ?? page.file?.assetId) !== undefined
  const said = {
    failed: kept ? s.notReadBody : s.notKeptBody,
    blank: s.noWordsBody,
    poor: s.poorBody,
    locked: s.fileLocked,
    unreadable: s.fileUnreadable,
  }[state]
  // A poor one has been looked at twice already: a third would say the same.
  const again = (state === 'failed' || state === 'blank') && kept
  return (
    <div className="mt-1 text-xs [overflow-wrap:anywhere]">
      {state === 'poor' && <p className="text-sm font-semibold">{s.poor}</p>}
      <p className={calm(state) ? '' : 'font-medium text-status-warn'}>{said}</p>
      <button type="button" onClick={() => onTyping(true)} className={MAIN}>
        {s.typeIn}
      </button>
      {again && (
        <button type="button" onClick={onRetry} className="min-h-tap font-semibold text-brand-ink underline">
          {s.readAgain}
        </button>
      )}
    </div>
  )
}
