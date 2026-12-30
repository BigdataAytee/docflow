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

import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'

import { useCompany } from '../../app/context'
import { Icon, useFocusOnOpen } from '../../ui'
import { format } from '../../domain/locale/data/strings'
import { MAX_ZOOM, clampPan, clampZoom, focusOn, meantBy, widthZoom } from './gesture'
import { excerptOf, highlights, wordsUnder } from './match'
import type { Preview } from './preview'
import { SheetPage, isSheet } from './SheetTable'
import { Marked, MarkedText } from './Why'

export interface PageViewerProps {
  readonly count: number
  /** One at a time: a page nobody has turned to is a picture nobody fetched. */
  readonly pageAt: (index: number) => Preview | undefined
  readonly start?: number
  /** What was searched for, lit up wherever it is on a page. */
  readonly find?: string
  /** `REQ-0001`: which enquiry this is, since the screen behind is covered. */
  readonly title: string
  readonly onClose: () => void
  /** The tap from here to the details. Absent when they are what is behind. */
  readonly onDetails?: () => void
  /** What to do with it, under the picture: make its quotation, or open the one it has. */
  readonly next?: { readonly label: string; readonly go: () => void } | undefined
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

export function PageViewer({ count, pageAt, start = 0, find = '', title, onClose, onDetails, next }: PageViewerProps) {
  const { strings } = useCompany()
  const closer = useFocusOnOpen<HTMLButtonElement>()
  const [index, setIndex] = useState(start)
  const [at, setAt] = useState<Placement>(AT_REST)
  const [held, setHeld] = useState(false)
  /** The picture's own size, which is what the boxes on it are fractions of. */
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null)
  /** A page as long as an email zooms further, or it could never be read. */
  const [most, setMost] = useState(MAX_ZOOM)
  const words = useRef<HTMLDivElement>(null)
  const fingers = useRef(new Map<number, Point>())
  const began = useRef<Began | null>(null)

  // Pasted words scroll to the match; a picture has its own way (`onLoad`).
  useEffect(() => {
    words.current?.querySelector('mark')?.scrollIntoView?.({ block: 'center' })
  }, [index])

  const page = pageAt(index)
  if (page === undefined) return null

  const lit = page.page === undefined || find === '' ? [] : highlights(page.page, find)
  const boxes = wordsUnder(page.page?.words, lit)
  const first = lit[0]

  const turn = (to: number): void => {
    if (to < 0 || to >= count) return
    setIndex(to)
    setNatural(null)
    setAt(AT_REST)
  }
  const zoom = (scale: number): void =>
    setAt((now) => (scale <= 1 ? AT_REST : { ...now, scale: clampZoom(scale, most) }))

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
        : clampZoom(from.at.scale * (Math.hypot(a.x - b.x, a.y - b.y) / from.spread), most)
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
      count,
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
          {page.kind === 'text' && page.page !== undefined && isSheet(page.page) ? (
            // Moved about in its own box, so a finger on it turns no pages.
            <div className="mx-3 h-full overflow-y-auto rounded-2xl bg-surface" onPointerDown={(event) => event.stopPropagation()}>
              <SheetPage key={index} page={page.page} lit={lit} />
            </div>
          ) : page.kind === 'image' ? (
            <>
              <img
                key={index}
                src={page.src}
                alt={format(strings.requests.pageAlt, { n: String(index + 1) })}
                draggable={false}
                onLoad={(event) => {
                  const image = event.currentTarget
                  const size = { w: image.naturalWidth, h: image.naturalHeight }
                  // Laid-out size: a transform does not change it.
                  const stage = { w: image.offsetWidth, h: image.offsetHeight }
                  setNatural(size)
                  setMost(Math.max(MAX_ZOOM, widthZoom(stage, size) * 2))
                  const [box] = boxes
                  if (box === undefined) return
                  const [, , , y, , h] = box
                  const there = focusOn(stage, size, { y, h })
                  if (there !== null) setAt(there)
                }}
                className="h-full w-full select-none object-contain"
              />
              {natural !== null && boxes.length > 0 && (
                /* `meet` centres the drawing exactly as `object-contain`
                   centres the picture, so the two stay registered. */
                <svg
                  aria-hidden="true"
                  viewBox={`0 0 ${natural.w} ${natural.h}`}
                  preserveAspectRatio="xMidYMid meet"
                  className="pointer-events-none absolute inset-0 h-full w-full"
                >
                  {boxes.map(([start, , x, y, w, h]) => (
                    <rect
                      key={start}
                      data-testid="lit"
                      x={(x - 0.006) * natural.w}
                      y={y * natural.h - natural.w * 0.006}
                      width={(w + 0.012) * natural.w}
                      height={h * natural.h + natural.w * 0.012}
                      rx={natural.w * 0.006}
                      // In the picture's own units, so zooming thickens the
                      // line no faster than it does the letters inside it.
                      strokeWidth={natural.w * 0.005}
                      className="fill-status-warn/20 stroke-status-warn"
                    />
                  ))}
                </svg>
              )}
            </>
          ) : (
            <div
              ref={words}
              tabIndex={0}
              role="group"
              aria-label={format(strings.requests.pageAlt, { n: String(index + 1) })}
              className="mx-3 h-full overflow-y-auto whitespace-pre-wrap rounded-2xl bg-surface p-4 text-sm [overflow-wrap:anywhere]"
            >
              {/* A file's own name goes above its words, which moves them down. */}
              <MarkedText
                text={page.text}
                ranges={
                  page.page === undefined || !page.text.endsWith(page.page.text)
                    ? []
                    : lit.map(({ start, end }) => {
                        const down = page.text.length - (page.page?.text.length ?? 0)
                        return { start: start + down, end: end + down }
                      })
                }
              />
            </div>
          )}
        </div>
      </div>

      {/* In words as well: a reader cannot see a box, and a picture read before
          words had places has none to draw. */}
      {page.kind === 'image' && page.page !== undefined && first !== undefined && (
        <p className="z-10 mx-3 mt-2 rounded-xl bg-surface px-3 py-2 text-center text-xs [overflow-wrap:anywhere]">
          <Marked {...excerptOf(page.page.text, first)} />
        </p>
      )}

      {next !== undefined && (
        <div className="z-10 px-3 pt-3">
          <button type="button" onClick={next.go} className="tap-scale mx-auto block min-h-tap w-full max-w-md rounded-full bg-gradient-to-b from-brand-light to-brand px-4 text-sm font-semibold text-white">
            {next.label}
          </button>
        </div>
      )}
      <div className="z-10 flex min-h-[3.5rem] items-center justify-center gap-3 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2">
        {count > 1 && (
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
                total: String(count),
              })}
            </p>
            <button
              type="button"
              onClick={() => turn(index + 1)}
              disabled={index === count - 1}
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
