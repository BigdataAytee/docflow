/**
 * ADDING AN ENQUIRY (the owner's decision of 22 Dec 2026).
 *
 * Four ways in, and the point of all four is that a trader's enquiry arrives
 * as a picture of somebody else's email:
 *
 *  · The ANDROID SHARE SHEET — screenshot the email, Share, DocFlow. The main
 *    path on a phone, and the one this cannot exercise in a browser: the
 *    intent lands in `src/native/share-target.ts` and arrives here as an
 *    already-chosen image.
 *  · The gallery, for a screenshot taken earlier.
 *  · The camera, for a printed RFQ on a counter.
 *  · Pasted text, which is how it works on a laptop and the only path with no
 *    picture at all.
 *
 * The gallery and the camera are SEPARATE buttons on purpose: §N's own note
 * says a bare file input opens the gallery on one phone and the camera on
 * another, so a trader who photographed the enquiry that morning could not
 * reach the shot. The same mistake is not worth making twice.
 *
 * THE TWO DUPLICATE CHECKS RUN HERE, at the moment of adding, because this is
 * the moment somebody is still holding the thing they are about to duplicate.
 * The image check refuses; the reference check asks. Neither ever makes a
 * second record quietly.
 */

import { useState } from 'react'

import { useCompany } from '../../app/context'
import { useFocusOnOpen } from '../../ui'
import { format } from '../../domain/locale/data/strings'
import { ACCEPTED, PhotoError, shrinkImage } from '../photos/resize'
import { fingerprintOf } from '../../domain/requests/fingerprint'
import { duplicateVerdict, type DuplicateVerdict } from '../../domain/requests/duplicates'
import type { RequestRecord } from '../../domain/requests/types'
import { readRfq } from './rfq'

/** What the sheet hands back: one page, and what was read off it. */
export interface AddedPage {
  readonly dataUrl?: string
  readonly fingerprint?: string
  readonly text: string
}

export interface AddRequestSheetProps {
  readonly requests: readonly RequestRecord[]
  readonly onCancel: () => void
  readonly onAdd: (page: AddedPage) => void | Promise<void>
  /** Chosen by the owner when an enquiry they already have turns up again. */
  readonly onAddToExisting: (request: RequestRecord, page: AddedPage) => void | Promise<void>
}

export function AddRequestSheet({
  requests,
  onCancel,
  onAdd,
  onAddToExisting,
}: AddRequestSheetProps) {
  const { strings, profile } = useCompany()
  // §V: an opened panel takes focus, which announces its name. The sweep in
  // `src/sweeps/announce.test.tsx` found this sheet the hour it was written —
  // which is what "including ones written later" in its name is for.
  const panel = useFocusOnOpen<HTMLElement>()
  const [page, setPage] = useState<AddedPage | null>(null)
  const [pasted, setPasted] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [verdict, setVerdict] = useState<DuplicateVerdict | null>(null)

  /** A picture, shrunk and fingerprinted before anything else happens. */
  const take = (file: File | undefined): void => {
    if (file === undefined) return
    setProblem(null)
    setBusy(true)
    void shrinkImage(file)
      .then(async (dataUrl) => {
        const fingerprint = await fingerprintOf(dataUrl)
        const taken: AddedPage = {
          dataUrl,
          text: pasted,
          ...(fingerprint === null ? {} : { fingerprint }),
        }
        setPage(taken)
        // Checked the moment it is chosen, not at save: the person is still
        // looking at the thing they are about to add twice.
        setVerdict(duplicateVerdict({ fingerprint: taken.fingerprint }, requests))
      })
      .catch((cause: unknown) => {
        setProblem(
          cause instanceof PhotoError && cause.field === 'not_an_image'
            ? strings.photo.notAnImage
            : format(strings.photo.failed, {
                reason: cause instanceof Error ? cause.message : String(cause),
              }),
        )
      })
      .finally(() => setBusy(false))
  }

  const text = page?.text === undefined || page.text === '' ? pasted : page.text
  const reading = readRfq(text, profile)
  const ready = page !== null || text.trim() !== ''

  /** The reference check runs on what the text says, so it waits for save. */
  const save = (): void => {
    const built: AddedPage = {
      ...(page?.dataUrl === undefined ? {} : { dataUrl: page.dataUrl }),
      ...(page?.fingerprint === undefined ? {} : { fingerprint: page.fingerprint }),
      text,
    }
    const found = duplicateVerdict(
      {
        ...(built.fingerprint === undefined ? {} : { fingerprint: built.fingerprint }),
        ...(reading.buyerReference === undefined
          ? {}
          : { buyerReference: reading.buyerReference }),
      },
      requests,
    )
    if (found.kind === 'new') {
      void onAdd(built)
      return
    }
    setVerdict(found)
  }

  const chosen = verdict !== null && verdict.kind !== 'new' ? verdict.request : null

  const file = (capture: boolean, label: string) => (
    <label className="raised tap-scale min-h-tap flex flex-1 items-center justify-center rounded-full bg-surface px-4 text-sm font-semibold">
      <input
        type="file"
        accept={ACCEPTED}
        {...(capture ? { capture: 'environment' as const } : {})}
        className="sr-only"
        onChange={(event) => {
          const picked = event.target.files?.[0]
          // Cleared, so choosing the SAME file twice still fires a change —
          // which is exactly the gesture the image check exists for.
          event.target.value = ''
          take(picked)
        }}
      />
      {label}
    </label>
  )

  return (
    <section
      ref={panel}
      tabIndex={-1}
      className="rounded-2xl border border-edge/10 bg-surface p-4 outline-none"
      aria-label={strings.requests.addTitle}
    >
      <h2 className="text-sm font-semibold">{strings.requests.addTitle}</h2>

      <div className="mt-3 flex gap-2">
        {file(false, strings.requests.addFromPhoto)}
        {file(true, strings.requests.addFromCamera)}
      </div>

      {page?.dataUrl !== undefined && (
        <img
          src={page.dataUrl}
          alt={format(strings.requests.pageAlt, { n: '1' })}
          className="mt-3 max-h-48 w-full rounded-lg object-contain"
        />
      )}

      <label className="mt-3 block text-xs font-medium opacity-70" htmlFor="rfq-paste">
        {strings.requests.addPasted}
      </label>
      <textarea
        id="rfq-paste"
        value={pasted}
        rows={4}
        onChange={(event) => setPasted(event.target.value)}
        placeholder={strings.requests.pasteHint}
        aria-label={strings.requests.addPasted}
        className="recessed mt-1 w-full rounded-lg p-3 text-sm"
      />

      {busy && <p className="mt-2 text-xs opacity-70">{strings.requests.reading}</p>}
      {problem !== null && (
        <p role="alert" className="mt-2 text-xs text-danger">
          {problem}
        </p>
      )}

      {/* What was read, before anything is saved: §N's review, in miniature. */}
      {ready && (
        <dl className="mt-3 grid grid-cols-[auto,1fr] gap-x-3 gap-y-1 text-xs">
          <dt className="opacity-70">{strings.requests.reference}</dt>
          <dd>{reading.buyerReference ?? strings.requests.referenceNone}</dd>
          <dt className="opacity-70">{strings.requests.deadline}</dt>
          <dd>{reading.deadlineAt ?? strings.requests.noDeadline}</dd>
          <dt className="opacity-70">{strings.requests.items}</dt>
          <dd>
            {reading.lineItems.length === 0
              ? strings.requests.itemsNone
              : format(strings.requests.itemCount, {
                  count: String(reading.lineItems.length),
                })}
          </dd>
        </dl>
      )}

      {reading.uncertain.map((value) => (
        <p key={value} className="mt-2 text-xs text-warning">
          {format(strings.requests.uncertain, { value })}
        </p>
      ))}

      {/* THE REFUSAL and THE QUESTION, which are not the same control. */}
      {chosen !== null && (
        <div role="alert" className="mt-3 rounded-lg border border-edge/10 p-3 text-xs">
          <p>
            {verdict?.kind === 'same_image'
              ? format(strings.requests.sameImage, { number: chosen.number })
              : format(strings.requests.sameReference, {
                  number: chosen.number,
                  reference: reading.buyerReference ?? '',
                })}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {verdict?.kind === 'same_reference' && (
              <button
                type="button"
                className="min-h-tap rounded-full bg-surface px-4 font-semibold"
                onClick={() => {
                  void onAddToExisting(chosen, {
                    ...(page?.dataUrl === undefined ? {} : { dataUrl: page.dataUrl }),
                    ...(page?.fingerprint === undefined
                      ? {}
                      : { fingerprint: page.fingerprint }),
                    text,
                  })
                }}
              >
                {format(strings.requests.addToThat, { number: chosen.number })}
              </button>
            )}
            {verdict?.kind === 'same_reference' && (
              <button
                type="button"
                className="min-h-tap rounded-full px-4 font-semibold underline"
                onClick={() => {
                  // Keeping it separate is a real answer: two orders can
                  // genuinely quote the same reference.
                  setVerdict(null)
                  void onAdd({
                    ...(page?.dataUrl === undefined ? {} : { dataUrl: page.dataUrl }),
                    ...(page?.fingerprint === undefined
                      ? {}
                      : { fingerprint: page.fingerprint }),
                    text,
                  })
                }}
              >
                {strings.requests.keepSeparate}
              </button>
            )}
          </div>
        </div>
      )}

      <div className="mt-4 flex gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="min-h-tap flex-1 rounded-full px-4 text-sm font-semibold"
        >
          {strings.common.cancel}
        </button>
        <button
          type="button"
          disabled={!ready || verdict?.kind === 'same_image'}
          onClick={save}
          className="raised tap-scale min-h-tap flex-1 rounded-full bg-gradient-to-b from-brand-light to-brand px-4 text-sm font-semibold text-white disabled:opacity-50"
        >
          {strings.requests.save}
        </button>
      </div>
    </section>
  )
}
