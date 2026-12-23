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

import { asTyped } from '../ai/spoken'
import { soundsLike } from '../customers/soundsLike'
import { minorAsTyped, typedMinor } from '../../domain/money/typed'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { useCompany } from '../../app/context'
import type { DocumentType } from '../../domain/documents/types'
import { format } from '../../domain/locale/data/strings'
import { tableFor } from '../../domain/locale/profile'
import { type ExtractedItem, extract } from '../ai/extract'
import { type ReviewState, confirm, reviewOf } from '../ai/review'
import { ACCEPTED, PhotoError, shrinkItemPhoto, shrinkPage } from '../photos/resize'
import { type CapturePorts, CaptureError, type CaptureRefusal } from './port'
import { Icon, useFocusOnOpen } from '../../ui'

export type CaptureKind = 'speak' | 'scan'

export interface CaptureSheetProps {
  readonly kind: CaptureKind
  readonly ports: CapturePorts
  readonly currency: string
  /** Who is already saved, so a name heard nearly right can be put right. */
  readonly customers?: readonly { readonly id: string; readonly name: string }[]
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
    /**
     * A picture nothing could read, chosen anyway (§N).
     *
     * Already shrunk to what a line item stores, so the caller has an asset
     * to write and not a phone-sized original. It arrives WITH the line
     * somebody typed beside it, and belongs to that line.
     */
    readonly photoDataUrl?: string
  }) => void
}

/**
 * The scan refusals §N answers with a GALLERY rather than a dead end.
 *
 * All three say the same thing — nothing here can read a picture: a browser
 * (`not_native`), a phone with no OCR installed (`no_engine`, the ladder's
 * Tier C), and a phone that could only read it by sending it away
 * (`not_on_device`). §N gives all three one answer: Tier C's Scan column is
 * "Gallery/manual", and "the web app keeps a gallery/file entry point ...
 * where unavailable, manual entry remains and the limitation is stated".
 *
 * A DECLINED CAMERA is deliberately not here. That is the person's own
 * answer rather than the device's, and §N's words for it already say where
 * to change their mind.
 */
const PICTURE_STILL_OFFERED: readonly CaptureRefusal[] = [
  'not_native',
  'no_engine',
  'not_on_device',
]

type Phase =
  | { readonly at: 'working'; readonly on: 'starting' | 'listening' | 'hearing' | 'reading' }
  | { readonly at: 'download'; readonly fraction?: number }
  | {
      readonly at: 'review'
      readonly state: ReviewState
      readonly partial: boolean
      /**
       * The chosen picture, when a picture is what was captured (§N).
       *
       * It takes the place of the verbatim text on this screen, because it
       * IS what came in: §N's "source image beside the editable result".
       */
      readonly picture?: string
      /** Its lines were read off it, so it is not a photo OF one of them. */
      readonly read?: boolean
    }
  /**
   * Take one or choose one. `why` is there when nothing here can READ it, in
   * which case it can still come along to be typed from (§N).
   */
  | { readonly at: 'pick'; readonly why?: CaptureRefusal }
  | { readonly at: 'refused'; readonly why: CaptureRefusal }

/** Worth another go; a browser without the parts for it is not. */
const AGAIN: readonly CaptureRefusal[] = [
  'no_permission',
  'no_microphone',
  'no_connection',
  'nothing_captured',
  'engine_failed',
]

export function CaptureSheet({ kind, ports, currency, customers = [], onClose, onConfirmed }: CaptureSheetProps) {
  const { profile, strings } = useCompany()
  const s = strings.capture
  const [phase, setPhase] = useState<Phase>({ at: 'working', on: kind === 'speak' ? 'starting' : 'reading' })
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
  /** The §N picker's hidden input, clicked by the visible button. */
  const file = useRef<HTMLInputElement | null>(null)
  const camera = useRef<HTMLInputElement | null>(null)
  /** A picture that could not be read AS A FILE — not a refusal, a bad file. */
  const [problem, setProblem] = useState<string | null>(null)
  const [storing, setStoring] = useState(false)

  const refuse = (thrown: unknown): void => {
    const why = thrown instanceof CaptureError ? thrown.refusal : 'engine_failed'
    /* Backing out is not a failure and is never reported as one. */
    if (why === 'cancelled') return onClose()
    /*
     * A picture that cannot be READ can still be CHOSEN (§N).
     *
     * The limitation is stated on that screen rather than swallowed, and
     * typing stays the way on — "where unavailable, manual entry remains
     * and the limitation is stated". Speaking has no equivalent: there is
     * no file somebody already has that stands in for a recording.
     */
    if (kind === 'scan' && PICTURE_STILL_OFFERED.includes(why)) return setPhase({ at: 'pick', why })
    setPhase({ at: 'refused', why })
  }

  const hear = async (): Promise<void> => {
    setPhase({ at: 'working', on: 'starting' })
    try {
      const captured = await ports.speech.listen({
        locale: profile.locale,
        words: Object.values(tableFor(profile).types).map((type) => type.label),
        onListening: () => setPhase({ at: 'working', on: 'listening' }),
        onHeard: () => setPhase({ at: 'working', on: 'hearing' }),
      })
      const extraction = { ...extract(asTyped(captured.text), { profile, currency }), originalText: captured.text }
      setItems([...extraction.items])
      setCustomerName(extraction.customerName ?? '')
      setPhase({ at: 'review', state: reviewOf(extraction), partial: captured.partial })
    } catch (thrown) {
      refuse(thrown)
    }
  }

  const download = (): void => {
    const started = Date.now()
    setPhase({ at: 'download', fraction: 0 })
    void ports.speech.download
      ?.fetch((fraction) => setPhase({ at: 'download', fraction }))
      .then(hear)
      .catch((thrown: unknown) => {
        // With no signal it fails at once, and the same words come straight
        // back: "Try again" looked like a button that did nothing.
        setTimeout(() => refuse(thrown), Math.max(0, 500 - (Date.now() - started)))
      })
  }

  /** However it is left, the microphone does not stay on behind it. */
  const open = useRef(false)
  useEffect(() => {
    open.current = true
    return () => {
      open.current = false
      // A moment later, because StrictMode unmounts and comes straight back.
      setTimeout(() => {
        if (!open.current) ports.speech.cancel?.()
      }, 0)
    }
  }, [ports])

  useEffect(() => {
    if (started.current) return
    started.current = true

    /*
     * AVAILABILITY IS ASKED, not assumed — which is what the port said all
     * along and nothing did.
     *
     * `port.ts` documents `availability()` as "asked before the button is
     * offered, so a phone that cannot do this shows a plain explanation
     * instead of a control that fails when pressed". It was declared on both
     * ports, implemented on both sides, and called by nothing but the test
     * fixtures — the shape CLAUDE.md warns the declared-field sweep cannot
     * see, because a fixture implementing a method makes it read as used.
     *
     * Asking it first is also the only way a browser reaches the picture
     * chooser WITHOUT first starting a read it cannot finish.
     */
    void (kind === 'speak' ? ports.speech : ports.text)
      .availability()
      .then(async (availability) => {
        if (!availability.ok) throw new CaptureError(availability.why)
        // A camera opens from somebody's own tap or not at all.
        if (kind === 'scan') return setPhase({ at: 'pick' })
        if ((await ports.speech.download?.held()) === false) return setPhase({ at: 'download' })
        return hear()
      })
      .catch(refuse)
    // `hear` and `refuse` read nothing that changes while this is open.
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
  const [typing, setTyping] = useState<{ readonly index: number; readonly text: string } | null>(null)
  const setPrice = (index: number, typed: string) => {
    // What is in the box is what was typed: "12." is on its way to "12.50".
    setTyping({ index, text: typed })
    setItems((current) =>
      current.map((item, at) => {
        if (at !== index) return item
        const { unitPriceMinor: _cleared, ...rest } = item
        const minor = typedMinor(typed, currency)
        return minor === null ? rest : { ...rest, unitPriceMinor: minor }
      }),
    )
  }

  /**
   * A chosen picture, on its way to the draft (§N).
   *
   * SHRUNK HERE, with the same function the Items step uses, so what leaves
   * this sheet is exactly what a line item stores — 640px at quality 0.7,
   * inside `ITEM_PHOTO_BUDGET`. A phone-sized original would be a several-
   * megabyte asset on a document that goes out over metered data, and the
   * picture is a reference to type from, not an archive.
   *
   * IT LANDS ON THE REVIEW SCREEN, not straight on a draft — and that is the
   * whole reason this is worth building. A line item's description is NOT
   * editable in the Items step once the line exists: it is drawn as text
   * beside the photo and the delete button. A picture handed to the builder
   * on a nameless line would therefore be a row nobody could name, and the
   * only way out of it would be to delete the line and lose the picture.
   *
   * So the words are typed HERE, beside the picture, on the screen that
   * already edits descriptions, quantities and prices — and the line reaches
   * the draft named, with the picture on it.
   */
  const chose = (picked: File | undefined) => {
    if (picked === undefined) return
    setProblem(null)
    setStoring(true)
    const readable = phase.at === 'pick' && phase.why === undefined
    void (readable ? readIt(picked) : Promise.resolve(false))
      .then((read) => {
        if (!read) return keepIt(picked)
      })
      .catch((cause: unknown) => {
        setStoring(false)
        setPhase({ at: 'pick', ...(readable ? {} : phase.at === 'pick' ? phase : {}) })
        setProblem(
          cause instanceof PhotoError && cause.field === 'not_an_image'
            ? strings.photo.notAnImage
            : format(strings.photo.failed, {
                reason: cause instanceof Error ? cause.message : String(cause),
              }),
        )
      })
  }

  /**
   * Read, and put beside what was read (§N: "source image beside the editable
   * result"). At reading size, not a line item's: 640px is enough to look at
   * and too little to read small print from.
   *
   * False when there were no lines to be had, whatever the reason. The picture
   * is then worth exactly what it was before anybody tried.
   */
  const readIt = async (picked: File): Promise<boolean> => {
    const dataUrl = await shrinkPage(picked)
    setPhase({ at: 'working', on: 'reading' })
    try {
      const captured = await ports.text.readImage({ dataUrl })
      const extraction = extract(captured.text, { profile, currency })
      if (extraction.items.length === 0) return false
      setItems([...extraction.items])
      setCustomerName(extraction.customerName ?? '')
      setPhase({
        at: 'review',
        state: reviewOf(extraction),
        partial: captured.partial,
        picture: dataUrl,
        read: true,
      })
      return true
    } catch {
      return false
    }
  }

  const keepIt = (picked: File): Promise<void> =>
    shrinkItemPhoto(picked)
      .then((dataUrl) => {
        /*
         * ONE EMPTY LINE, and no pretence that anything was read.
         *
         * `extract('')` rather than a hand-built `Extraction`: the review
         * state comes from the same function every other capture uses, so
         * there is one shape on this screen and not two. It carries no type,
         * no customer and no items, which is exactly true — nothing was read.
         */
        setItems([{ description: '', quantityMilli: 1000 }])
        setCustomerName('')
        setPhase({
          at: 'review',
          state: reviewOf(extract('', { profile, currency })),
          partial: false,
          picture: dataUrl,
        })
      })

  const near = soundsLike(customerName, customers)

  const title = kind === 'speak' ? s.speakTitle : s.scanTitle

  /*
   * DRAWN INTO THE BODY, not into the screen that opened it.
   *
   * `Shell` puts the routed page inside `<main className="relative z-[1]">`,
   * and `position` with a `z-index` makes that main a STACKING CONTEXT — so
   * every z-index inside it is sorted among its own siblings and then the
   * whole main is placed at 1. The bottom nav is a sibling of main at
   * `z-20`, which puts it above this sheet whatever number is written here:
   * `z-50` sorts the sheet inside main, not against the nav.
   *
   * On the phone that is a nav pill sitting ON the sheet's bottom button —
   * "Create the draft" and "Continue manually" both land under it, and a tap
   * there goes to the nav and navigates away from the sheet. Found by
   * looking at the screen at 390×844; no test in this project could see it,
   * because jsdom has no paint order and no hit testing.
   *
   * `ItemPhoto` met the same wall with its two-answer menu and the same
   * portal is the answer: a sibling of main cannot be sorted inside it.
   */
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center scrim p-0"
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
              {
                { starting: s.getting, listening: s.listening, hearing: s.working, reading: s.reading }[
                  phase.on
                ]
              }
            </p>
            {phase.on === 'listening' && (
              <>
                <p className="text-[12.5px] opacity-70">{s.speakHint}</p>
                <button
                  type="button"
                  onClick={() => void ports.speech.stop()}
                  className="raised tap-scale min-h-tap w-full rounded-full bg-gradient-to-b from-brand-light to-brand px-5 text-[13px] font-semibold text-white"
                >
                  {s.stop}
                </button>
              </>
            )}
          </div>
        )}

        {/* Asked for, with its size: it is somebody's data allowance (§N). */}
        {phase.at === 'download' && (
          <div className="space-y-3 py-4">
            <h3 className="text-[14px] font-semibold">{s.getTitle}</h3>
            <p className="text-[13.5px] leading-relaxed">
              {format(s.getWhy, { size: Math.ceil((ports.speech.download?.bytes ?? 0) / 1_000_000) })}
            </p>
            {phase.fraction === undefined ? (
              <button
                type="button"
                onClick={download}
                className="raised tap-scale min-h-tap w-full rounded-full bg-gradient-to-b from-brand-light to-brand px-5 text-[13px] font-semibold text-white"
              >
                {s.getIt}
              </button>
            ) : (
              <>
                <progress className="h-2 w-full" max={1} value={phase.fraction} aria-label={s.getTitle} />
                <p className="text-[12.5px] tabular-nums opacity-70">
                  {format(s.gettingIt, { percent: Math.floor(phase.fraction * 100) })}
                </p>
              </>
            )}
          </div>
        )}

        {/*
          NOTHING HERE CAN READ A PICTURE, SO ONE IS STILL OFFERED (§N).

          The limitation comes first, in the words that belong to the reason —
          a browser, a phone with no OCR, a phone that would have to send it
          away — and then what choosing a picture actually does. Both are
          true before anything is tapped, which is the difference between this
          and a control that explains itself only after it fails.

          Two ways on, never one: the picture, and typing. §N's "manual entry
          remains" is the second button, unchanged from every other refusal.
        */}
        {phase.at === 'pick' && (
          <div className="space-y-3 py-4" data-capture-pick={phase.why ?? 'ready'}>
            {phase.why === undefined ? (
              <p className="text-[13.5px] leading-relaxed">{s.scanHint}</p>
            ) : (
              <>
                <p className="text-[13.5px] leading-relaxed" role="alert">
                  {s.why[phase.why] ?? s.why['engine_failed']}
                </p>
                <p className="text-[12.5px] opacity-70">{s.pictureKept}</p>
              </>
            )}
            {/*
              TWO INPUTS, because one cannot ask for both.

              `ItemPhoto`'s two walks are the reason: `capture="environment"`
              does not offer the camera, it goes straight to it, and a person
              reaching for a picture they already have could not get to it.
            */}
            {([
              [camera, 'environment'],
              [file, undefined],
            ] as const).map(([ref, capture]) => (
              <input
                key={capture ?? 'gallery'}
                ref={ref}
                type="file"
                accept={ACCEPTED}
                {...(capture === undefined ? {} : { capture })}
                tabIndex={-1}
                aria-hidden="true"
                className="sr-only"
                onChange={(event) => {
                  const picked = event.target.files?.[0]
                  // Cleared, so choosing the SAME file twice still fires.
                  event.target.value = ''
                  chose(picked)
                }}
              />
            ))}
            <button
              type="button"
              disabled={storing}
              data-capture-take
              onClick={() => camera.current?.click()}
              className="w-full rounded-full bg-brand py-3 text-[13.5px] font-semibold text-white disabled:opacity-70"
            >
              {strings.photo.takeNow}
            </button>
            <button
              type="button"
              disabled={storing}
              data-capture-choose
              onClick={() => file.current?.click()}
              className="glass-pill min-h-tap w-full rounded-full text-[13.5px] font-semibold text-brand-ink disabled:opacity-70"
            >
              {strings.photo.chooseExisting}
            </button>
            <button
              type="button"
              onClick={() => onConfirmed({ items: [] })}
              className="glass-pill min-h-tap w-full rounded-full text-[13.5px] font-semibold text-brand-ink"
            >
              {s.continueManually}
            </button>
            {problem !== null && (
              <p role="alert" className="text-[12.5px] text-status-bad">
                {problem}
              </p>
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
            {kind === 'speak' && AGAIN.includes(phase.why) && (
              <button
                type="button"
                onClick={phase.why === 'no_connection' ? download : () => void hear()}
                className="glass-pill min-h-tap w-full rounded-full text-[13.5px] font-semibold text-brand-ink"
              >
                {s.tryAgain}
              </button>
            )}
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
              WHAT CAME IN, SHOWN AS IT CAME IN (§N).

              For words, that is the text VERBATIM — the only way to tell a
              mis-hearing from a mis-parse: "20 bags" read as "20 bugs" and
              "twenty bags" read as "20 bags" produce the same-looking mistake
              in the list below and completely different fixes.

              For a picture nothing could read, it is the PICTURE — §N's
              "source image beside the editable result". A "What the phone
              heard" box over an empty string would be a box claiming a
              reading that never happened.
            */}
            {phase.picture !== undefined && (
              <img
                src={phase.picture}
                alt={s.pictureAlt}
                data-capture-picture
                className="max-h-[38dvh] w-full rounded-xl object-contain"
              />
            )}
            {(phase.picture === undefined || phase.read === true) && (
              <div className="rounded-xl bg-ink/[0.04] px-3 py-2">
                <p className="text-[10px] font-semibold uppercase tracking-wide">
                  {phase.read === true ? s.readText : s.heard}
                </p>
                <p className="mt-1 max-h-40 overflow-y-auto whitespace-pre-wrap text-[12.5px] leading-relaxed" data-capture-original>
                  {phase.state.extraction.originalText}
                </p>
              </div>
            )}

            <p className="text-[12.5px] opacity-70">
              {phase.picture === undefined || phase.read === true ? s.reviewHint : s.typeFromPicture}
            </p>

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
            {kind === 'speak' && near.length > 0 && (
              <div className="flex flex-wrap items-center gap-2" data-capture-near>
                <span className="text-[12.5px] opacity-70">{s.didYouMean}</span>
                {near.map((row) => (
                  <button
                    key={row.id}
                    type="button"
                    onClick={() => setCustomerName(row.name)}
                    className="glass-pill min-h-tap rounded-full px-4 text-[13px] font-semibold text-brand-ink"
                  >
                    {row.name}
                  </button>
                ))}
              </div>
            )}

            {phase.state.flags
              .filter((flag) => flag.flag === 'unreadable')
              .map((flag) => (
                <p
                  key={flag.source}
                  role="alert"
                  data-capture-missed
                  className="rounded-xl bg-status-warn-tint px-3 py-2 text-[12.5px] leading-relaxed text-status-warn"
                >
                  {format(s.missed, { text: flag.source ?? '' })}
                </p>
              ))}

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
                      /*
                        The field NAME as the placeholder, because on the
                        picture path this box starts empty — and it would be
                        the only empty box on the screen with nothing in it,
                        between a customer field and a price field that both
                        say what they are waiting for. On the spoken path it
                        never shows: there are words in it.
                      */
                      placeholder={strings.items.description}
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
                          typing?.index === index
                            ? typing.text
                            : item.unitPriceMinor === undefined
                              ? ''
                              : minorAsTyped(item.unitPriceMinor, currency)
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
              /*
               * NOTHING, AND NOTHING NAMED, ARE BOTH NOTHING.
               *
               * A line with no description is a row the builder draws as
               * blank text and gives no way to rename, so letting one
               * through would hand somebody a dead row. The picture path
               * starts on exactly that line, which is why the rule is here
               * and not only in a comment.
               */
              disabled={items.length === 0 || items.every((item) => item.description.trim() === '')}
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
                  /* The picture goes with the line it belongs to (§N, §G). */
                  ...(phase.picture === undefined || phase.read === true
                    ? {}
                    : { photoDataUrl: phase.picture }),
                })
              }}
              className="w-full rounded-full bg-brand py-3 text-[13.5px] font-semibold text-white disabled:opacity-70"
            >
              {s.confirm}
            </button>
            {kind === 'speak' && (
              <button
                type="button"
                onClick={() => void hear()}
                className="glass-pill min-h-tap w-full rounded-full text-[13.5px] font-semibold text-brand-ink"
              >
                {s.sayAgain}
              </button>
            )}
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}
