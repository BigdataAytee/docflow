/**
 * Speaking or photographing a document, and checking it before it is saved
 * (§N, §G).
 *
 * THE REVIEW IS THE POINT, not the recognition. §N: "nothing issues a
 * document, creates a payment, updates a customer or completes a delivery
 * without confirmation" — so this sheet is shaped so that the only way out
 * towards a draft is the confirm button. There is deliberately no path that
 * turns an extraction into a document without passing through the list a
 * person can see and edit.
 *
 * WHAT IS SHOWN, AND WHAT IS NOT:
 *
 *  · THE ORIGINAL TEXT, verbatim and always. §N requires it preserved, and
 *    it is the only way somebody can tell a mis-hearing from a mis-parse —
 *    "twenty bags" read as "20 bags" is right, "20 bags" read as "20 bugs"
 *    is not, and only the raw line shows which happened.
 *  · MISSING VALUES AS BLANKS, labelled. Never a guessed price, never a
 *    quantity of one assumed: §N's "missing fields stay blank" is the whole
 *    reason the extractor is deterministic, and filling them in here would
 *    undo it one layer up.
 *  · NO CONFIDENCE, EVER. §N forbids showing model confidence as calibrated
 *    probability, and a rules extractor has no probability at all — "87%
 *    sure" would be a number with nothing behind it. "Not heard" is both
 *    true and actionable.
 *
 * MONEY IS NOT COMPUTED HERE. The sheet carries quantities and unit prices
 * into the draft and `computeTotals` does the arithmetic, like every other
 * path in the app (Rule #3: no extractor is ever the authority for amounts).
 *
 * FAILURE STILL OFFERS THE WORK. §N: "failure always offers Continue
 * manually with whatever was recovered" — a run that caught half a sentence
 * shows that half rather than an error over an empty screen.
 */

import { useEffect, useRef, useState } from 'react'

import { useCompany } from '../../app/context'
import type { DocumentType } from '../../domain/documents/types'
import { type ExtractedItem, extract } from '../ai/extract'
import { type ReviewState, confirm, reviewOf } from '../ai/review'
import { type CapturePorts, CaptureError, type CaptureRefusal } from './port'
import { Icon, useFocusOnOpen } from '../../ui'

export type CaptureKind = 'speak' | 'scan'

export interface CaptureSheetProps {
  readonly kind: CaptureKind
  readonly ports: CapturePorts
  readonly currency: string
  readonly onClose: () => void
  /**
   * Called ONLY with a confirmed result. The type is the extraction's if it
   * named one — "delivery note for Okoro" makes a waybill (§D.5) — and the
   * caller decides the default when it did not.
   */
  readonly onConfirmed: (result: {
    readonly type?: DocumentType
    readonly customerName?: string
    readonly items: readonly ExtractedItem[]
  }) => void
}

type Phase =
  | { readonly at: 'working' }
  | { readonly at: 'review'; readonly state: ReviewState; readonly partial: boolean }
  | { readonly at: 'refused'; readonly why: CaptureRefusal }

export function CaptureSheet({ kind, ports, currency, onClose, onConfirmed }: CaptureSheetProps) {
  const { profile, strings } = useCompany()
  const s = strings.capture
  const [phase, setPhase] = useState<Phase>({ at: 'working' })
  const [items, setItems] = useState<ExtractedItem[]>([])
  const [customerName, setCustomerName] = useState('')
  /*
   * THE SHARED HOOK, not a local `focus()` call.
   *
   * It also returns focus to whatever opened the sheet when it closes, which
   * a hand-rolled version forgets — and a sweep asserts every `*Sheet.tsx`
   * uses it, because a panel that appears without taking focus is silent to
   * a screen reader and the failure is invisible to everyone who can see it.
   * That sweep caught this file.
   */
  const panel = useFocusOnOpen<HTMLDivElement>()
  /*
   * ONE RUN PER OPEN. React runs effects twice in StrictMode, and a second
   * `listen` would open a second microphone session — the first one's
   * results then arrive against a call nobody is waiting on.
   */
  const started = useRef(false)

  useEffect(() => {
    if (started.current) return
    started.current = true

    const run = kind === 'speak'
      ? ports.speech.listen({ locale: profile.locale })
      : ports.text.read({ source: 'camera' })

    void run
      .then((captured) => {
        const extraction = extract(captured.text, { profile, currency })
        setItems([...extraction.items])
        setCustomerName(extraction.customerName ?? '')
        setPhase({ at: 'review', state: reviewOf(extraction), partial: captured.partial })
      })
      .catch((thrown: unknown) => {
        const why = thrown instanceof CaptureError ? thrown.refusal : 'engine_failed'
        /* Backing out is not a failure and is never reported as one. */
        if (why === 'cancelled') {
          onClose()
          return
        }
        setPhase({ at: 'refused', why })
      })
  }, [kind, ports, profile, currency, onClose])

  /* Escape leaves it; `useFocusOnOpen` above puts focus in it (§G). */
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const setItem = (index: number, patch: Partial<ExtractedItem>) =>
    setItems((current) =>
      current.map((item, at) => (at === index ? { ...item, ...patch } : item)),
    )

  /**
   * A price cleared back to nothing, rather than set to zero.
   *
   * Its own function because `exactOptionalPropertyTypes` will not let a
   * spread carry `undefined` — and that strictness is right here. §N's
   * "missing fields stay blank" only holds if REMOVING a value is a
   * different act from setting it to zero, and a zero on a document claims
   * the goods were free.
   */
  const setPrice = (index: number, typed: string) =>
    setItems((current) =>
      current.map((item, at) => {
        if (at !== index) return item
        const { unitPriceMinor: _cleared, ...rest } = item
        if (typed.trim() === '') return rest
        return { ...rest, unitPriceMinor: Math.round(Number(typed) * 100) }
      }),
    )

  const title = kind === 'speak' ? s.speakTitle : s.scanTitle

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-0"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        ref={panel}
        tabIndex={-1}
        data-capture-sheet={kind}
        className="glass-solid max-h-[88dvh] w-full max-w-[520px] overflow-y-auto rounded-t-3xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))] outline-none"
      >
        <div className="mb-3 flex items-center gap-2">
          <Icon name={kind === 'speak' ? 'microphone' : 'camera'} size={1.1} />
          <h2 className="flex-1 text-[15px] font-semibold">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={strings.common.cancel}
            className="min-h-tap min-w-tap rounded-full text-lg leading-none"
          >
            ×
          </button>
        </div>

        {phase.at === 'working' && (
          <div className="space-y-3 py-6 text-center" role="status">
            <p className="text-[14px] font-medium">
              {kind === 'speak' ? s.listening : s.reading}
            </p>
            {kind === 'speak' && (
              <>
                <p className="text-[12.5px] opacity-70">{s.speakHint}</p>
                <button
                  type="button"
                  onClick={() => void ports.speech.stop()}
                  className="glass-pill min-h-tap rounded-full px-5 text-[13px] font-semibold text-brand-ink"
                >
                  {s.stop}
                </button>
              </>
            )}
          </div>
        )}

        {phase.at === 'refused' && (
          <div className="space-y-3 py-4" data-capture-refused={phase.why}>
            <p className="text-[13.5px] leading-relaxed" role="alert">
              {s.why[phase.why] ?? s.why['engine_failed']}
            </p>
            {/*
              §N's "never a dead button": a refusal explains itself AND leaves
              a way forward. Typing was always the way this app worked; the
              microphone was only ever a shortcut past it.
            */}
            <button
              type="button"
              onClick={() => onConfirmed({ items: [] })}
              className="w-full rounded-full bg-brand py-3 text-[13.5px] font-semibold text-white"
            >
              {s.continueManually}
            </button>
          </div>
        )}

        {phase.at === 'review' && (
          <div className="space-y-3">
            {phase.partial && (
              <p className="rounded-xl bg-status-warn-tint px-3 py-2 text-[12.5px] text-status-warn">
                {s.partial}
              </p>
            )}

            {/*
              WHAT THE PHONE ACTUALLY HEARD, verbatim (§N).

              The only way to tell a mis-hearing from a mis-parse: "20 bags"
              read as "20 bugs" and "twenty bags" read as "20 bags" produce
              the same-looking mistake in the list below and completely
              different fixes.
            */}
            <div className="rounded-xl bg-ink/[0.04] px-3 py-2">
              <p className="text-[10px] font-semibold uppercase tracking-wide">{s.heard}</p>
              <p className="mt-1 text-[12.5px] leading-relaxed" data-capture-original>
                {phase.state.extraction.originalText}
              </p>
            </div>

            <p className="text-[12.5px] opacity-70">{s.reviewHint}</p>

            <label className="block">
              <span className="text-[11px] font-semibold uppercase tracking-wide">
                {s.customer}
              </span>
              <input
                value={customerName}
                onChange={(event) => setCustomerName(event.target.value)}
                placeholder={s.noCustomer}
                aria-label={s.customer}
                className="sunken mt-1 min-h-tap w-full rounded-xl px-3 text-[13.5px]"
              />
            </label>

            {items.length === 0 ? (
              <p className="py-3 text-[13px]" data-capture-empty>
                {s.nothingFound}
              </p>
            ) : (
              <ul className="space-y-2" data-capture-items>
                {items.map((item, index) => (
                  /*
                   * KEYED BY POSITION, NOT BY CONTENT.
                   *
                   * The key was `${description}-${index}`, so every keystroke
                   * changed it, React remounted the input, and focus was lost
                   * after one character — on a review screen whose entire
                   * purpose is correcting what was misheard. A test caught it
                   * because an edited value came back empty; on a phone it
                   * would have been unusable.
                   *
                   * The list is never reordered here, so position is stable.
                   */
                  <li key={index} className="glass rounded-xl p-2.5">
                    <input
                      value={item.description}
                      onChange={(event) => setItem(index, { description: event.target.value })}
                      aria-label={strings.items.description}
                      className="sunken min-h-tap w-full rounded-lg px-2.5 text-[13px]"
                    />
                    <div className="mt-2 flex gap-2">
                      <input
                        inputMode="decimal"
                        value={String(item.quantityMilli / 1000)}
                        onChange={(event) =>
                          setItem(index, {
                            quantityMilli: Math.round(Number(event.target.value || 0) * 1000),
                          })
                        }
                        aria-label={strings.items.quantity}
                        className="sunken min-h-tap w-20 rounded-lg px-2.5 text-[13px] tabular-nums"
                      />
                      {/*
                        A PRICE THAT WAS NOT HEARD STAYS EMPTY (§N).

                        Not zero, and not a guess: an empty field asks for the
                        number, and a zero quietly claims the goods were free.
                      */}
                      <input
                        inputMode="decimal"
                        value={
                          item.unitPriceMinor === undefined ? '' : String(item.unitPriceMinor / 100)
                        }
                        onChange={(event) => setPrice(index, event.target.value)}
                        placeholder={s.noPrice}
                        aria-label={strings.items.unitPrice}
                        className="sunken min-h-tap flex-1 rounded-lg px-2.5 text-[13px] tabular-nums"
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {/*
              THE ONLY WAY TO A DRAFT.

              `confirm` takes the EDITED values and stamps the moment a person
              saw them; there is no `toDraft(extraction)` anywhere, so no
              future caller has a route around this button (§N).
            */}
            <button
              type="button"
              disabled={items.length === 0}
              data-capture-confirm
              onClick={() => {
                const confirmed = confirm(
                  phase.state,
                  {
                    items,
                    ...(customerName.trim() === '' ? {} : { customerName: customerName.trim() }),
                  },
                  new Date().toISOString(),
                )
                onConfirmed({
                  ...(confirmed.type === undefined ? {} : { type: confirmed.type }),
                  ...(confirmed.customerName === undefined
                    ? {}
                    : { customerName: confirmed.customerName }),
                  items: confirmed.items,
                })
              }}
              className="w-full rounded-full bg-brand py-3 text-[13.5px] font-semibold text-white disabled:opacity-70"
            >
              {s.confirm}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
