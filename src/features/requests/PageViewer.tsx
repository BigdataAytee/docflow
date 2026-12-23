/**
 * THE PICTURE, FULL SCREEN — what a tap on any thumbnail opens.
 *
 * Pinch to zoom, swipe between the pages of ONE request, swipe down to close.
 * Every gesture has a control beside it: a double tap or `+` zooms, the arrows
 * turn pages, and the close button takes focus on the way in — because a
 * reader, a keyboard and one thumb holding a box cannot pinch.
 *
 * OUT OF THE SCREEN'S STACKING CONTEXT, like every overlay here: `Shell`'s
 * main is one, so an overlay written inside it sorts among main's children
 * and the demo banner lands on top of the only way out.
 */

import { useRef, useState, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'

import { useCompany } from '../../app/context'
import { Icon, useFocusOnOpen } from '../../ui'
import { format } from '../../domain/locale/data/strings'
import { clampPan, clampZoom, meantBy } from './gesture'
import type { Preview } from './preview'

export interface PageViewerProps {
  readonly pages: readonly Preview[]
  readonly start?: number
  /** `REQ-0001`: which enquiry this is, since the screen behind is covered. */
  readonly title: string
  readonly onClose: () => void
  /** The tap from here to the details. Absent when they are what is behind. */
  readonly onDetails?: () => void
}

interface Placement {
  readonly scale: number
  readonly x: number
  readonly y: number
}
const AT_REST: Placement = { scale: 1, x: 0, y: 0 }
const DOUBLE_TAP = 2.5

interface Point {
  readonly x: number
  readonly y: number
}
/** Where the fingers were when this gesture began, or last changed number. */
interface Began {
  readonly centre: Point
  readonly spread: number
  readonly at: Placement
}

const BUTTON =
  'raised tap-scale flex min-h-tap min-w-[2.75rem] items-center justify-center rounded-full bg-surface px-4 text-sm font-semibold'

export function PageViewer({ pages, start = 0, title, onClose, onDetails }: PageViewerProps) {
  const { strings } = useCompany()
  const closer = useFocusOnOpen<HTMLButtonElement>()
  const [index, setIndex] = useState(start)
  const [at, setAt] = useState<Placement>(AT_REST)
  const [held, setHeld] = useState(false)
  const fingers = useRef(new Map<number, Point>())
  const began = useRef<Began | null>(null)

  const page = pages[index]
  if (page === undefined) return null

  const turn = (to: number): void => {
    if (to < 0 || to >= pages.length) return
    setIndex(to)
    setAt(AT_REST)
  }
  const zoom = (scale: number): void =>
    setAt((now) => (scale <= 1 ? AT_REST : { ...now, scale: clampZoom(scale) }))

  /** Re-anchored whenever a finger lands or lifts, so the page never jumps. */
  const begin = (from: Placement): void => {
    const points = [...fingers.current.values()]
    const [a, b] = points
    if (a === undefined) {
      began.current = null
      return
    }
    began.current = {
      centre: b === undefined ? a : { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      spread: b === undefined ? 0 : Math.hypot(a.x - b.x, a.y - b.y),
      at: from,
    }
  }

  const down = (event: PointerEvent<HTMLDivElement>): void => {
    if (fingers.current.size === 2) return
    event.currentTarget.setPointerCapture?.(event.pointerId)
    fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    setHeld(true)
    begin(at)
  }

  const move = (event: PointerEvent<HTMLDivElement>): void => {
    if (!fingers.current.has(event.pointerId)) return
    fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    const from = began.current
    const [a, b] = [...fingers.current.values()]
    if (from === null || a === undefined) return
    const centre = b === undefined ? a : { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
    const scale =
      b === undefined || from.spread === 0
        ? from.at.scale
        : clampZoom(from.at.scale * (Math.hypot(a.x - b.x, a.y - b.y) / from.spread))
    const box = event.currentTarget.getBoundingClientRect()
    const x = from.at.x + centre.x - from.centre.x
    const y = from.at.y + centre.y - from.centre.y
    setAt(
      scale > 1
        ? { scale, x: clampPan(x, scale, box.width), y: clampPan(y, scale, box.height) }
        : { scale, x, y },
    )
  }

  const up = (event: PointerEvent<HTMLDivElement>, cancelled = false): void => {
    if (!fingers.current.delete(event.pointerId)) return
    if (fingers.current.size > 0) {
      begin(at)
      return
    }
    setHeld(false)
    const from = began.current
    began.current = null
    if (from === null || cancelled || at.scale > 1) return
    const meant = meantBy({
      dx: event.clientX - from.centre.x,
      dy: event.clientY - from.centre.y,
      // Where it STARTED: pinching back out to full size is not a swipe.
      scale: from.at.scale,
      index,
      count: pages.length,
      rtl: getComputedStyle(event.currentTarget).direction === 'rtl',
    })
    if (meant === 'close') onClose()
    else if (meant === 'next') turn(index + 1)
    else if (meant === 'previous') turn(index - 1)
    else setAt(AT_REST)
  }

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex flex-col bg-navy"
      role="dialog"
      aria-modal="true"
      aria-label={format(strings.requests.pagesOf, { number: title })}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClose()
        if (event.key === 'ArrowRight') turn(index + 1)
        if (event.key === 'ArrowLeft') turn(index - 1)
        if (event.key === '+' || event.key === '=') zoom(at.scale * 1.5)
        if (event.key === '-') zoom(at.scale / 1.5)
      }}
    >
      {/* Layered over the page: a zoomed picture must never cover the way out. */}
      <div className="z-10 flex items-center gap-2 px-3 pb-2 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <button
          ref={closer}
          type="button"
          onClick={onClose}
          aria-label={strings.requests.pageClose}
          className={BUTTON}
        >
          <Icon name="x" size={1.1} />
        </button>
        <p className="min-w-0 flex-1 truncate text-center text-sm font-semibold text-white">
          {title}
        </p>
        {onDetails !== undefined && (
          <button type="button" onClick={onDetails} className={BUTTON}>
            {strings.requests.details}
          </button>
        )}
      </div>

      <div
        data-testid="page-stage"
        className={`relative min-h-0 flex-1 overflow-hidden ${
          page.kind === 'image' ? 'touch-none' : 'touch-pan-y'
        }`}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={(event) => up(event)}
        onPointerCancel={(event) => {
          up(event, true)
          setAt((now) => (now.scale > 1 ? now : AT_REST))
        }}
        onDoubleClick={() => page.kind === 'image' && zoom(at.scale > 1 ? 1 : DOUBLE_TAP)}
      >
        <div
          className={`h-full w-full ${held ? '' : 'motion-safe:transition-transform motion-safe:duration-150'}`}
          style={{ transform: `translate(${at.x}px, ${at.y}px) scale(${at.scale})` }}
        >
          {page.kind === 'image' ? (
            <img
              src={page.src}
              alt={format(strings.requests.pageAlt, { n: String(index + 1) })}
              draggable={false}
              className="h-full w-full select-none object-contain"
            />
          ) : (
            <div
              tabIndex={0}
              role="group"
              aria-label={format(strings.requests.pageAlt, { n: String(index + 1) })}
              className="mx-3 h-full overflow-y-auto whitespace-pre-wrap rounded-2xl bg-surface p-4 text-sm [overflow-wrap:anywhere]"
            >
              {page.text}
            </div>
          )}
        </div>
      </div>

      <div className="z-10 flex min-h-[3.5rem] items-center justify-center gap-3 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2">
        {pages.length > 1 && (
          <>
            <button
              type="button"
              onClick={() => turn(index - 1)}
              disabled={index === 0}
              aria-label={strings.requests.pagePrevious}
              className={`${BUTTON} disabled:invisible`}
            >
              <span className="rtl:rotate-180">
                <Icon name="arrow-left" size={1.1} />
              </span>
            </button>
            <p role="status" className="text-sm font-semibold tabular-nums text-white">
              {format(strings.requests.pageOf, {
                n: String(index + 1),
                total: String(pages.length),
              })}
            </p>
            <button
              type="button"
              onClick={() => turn(index + 1)}
              disabled={index === pages.length - 1}
              aria-label={strings.requests.pageNext}
              className={`${BUTTON} disabled:invisible`}
            >
              <span className="rotate-180 rtl:rotate-0">
                <Icon name="arrow-left" size={1.1} />
              </span>
            </button>
          </>
        )}
      </div>
    </div>,
    document.body,
  )
}
