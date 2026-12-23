/**
 * THE ONE SHEET, for every short question that rises from the foot of the screen.
 *
 * Each of them had been drawn its own way, and two were drawn where nobody
 * was looking: "Who is this from?" and the `···` actions were panels at the
 * foot of a page that is several screens long, opened from the top of it.
 *
 * OUT OF THE SCREEN'S STACKING CONTEXT. `Shell` draws the page inside
 * `<main className="relative z-[1]">`, which makes main a stacking context: a
 * sheet written at `z-50` inside it is sorted among main's own children, and
 * the nav pill — main's sibling at `z-20` — lands on top of the bottom row.
 *
 * Its own component so `useFocusOnOpen` mounts WITH the sheet.
 */

import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'

import { useFocusOnOpen } from './focus'

export interface SheetProps {
  readonly label: string
  /** Absent when the question has no "neither": both answers are one tap. */
  readonly onDismiss?: () => void
  readonly children: ReactNode
}

export function Sheet({ label, onDismiss, children }: SheetProps) {
  const panel = useFocusOnOpen<HTMLElement>()
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center scrim p-0"
      role="dialog"
      aria-modal="true"
      aria-label={label}
      onClick={(event) => {
        // The backdrop only. A tap that lands on the sheet is a choice, not
        // a dismissal.
        if (event.target === event.currentTarget) onDismiss?.()
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onDismiss?.()
      }}
    >
      <section
        ref={panel}
        tabIndex={-1}
        className="glass-solid max-h-[85dvh] w-full max-w-[520px] overflow-y-auto rounded-t-3xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))] outline-none"
      >
        {children}
      </section>
    </div>,
    document.body,
  )
}

/** What it is, and the way out of it. */
export function SheetHead({ title, close, onClose }: { title: string; close: string; onClose: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h2 className="text-sm font-semibold">{title}</h2>
      <button
        type="button"
        onClick={onClose}
        aria-label={close}
        className="min-h-tap min-w-tap text-lg leading-none opacity-70"
      >
        ✕
      </button>
    </div>
  )
}
