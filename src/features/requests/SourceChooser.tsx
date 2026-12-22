/**
 * WHERE THE PICTURE COMES FROM — and nothing else (22 Dec 2026).
 *
 * Three taps are possible here and all three are the SAME tap: pick the
 * image. There is no field, no preview and no save, because the picking is
 * the save — everything a form would have asked is worked out in
 * `ingest.ts` the moment the picture lands.
 *
 * The three are separate buttons rather than one, for the reason §N already
 * records: a bare file input opens the gallery on one phone and the camera on
 * another, so a trader who photographed the enquiry that morning could not
 * reach the shot. The clipboard is the third because on a laptop — and on a
 * phone with a cropped screenshot — that is where the picture already is.
 *
 * On the phone the main route is none of these: the Android share sheet hands
 * the image straight in, and this chooser is what the `+` offers when somebody
 * is already standing in the app.
 *
 * A SHEET AT THE BOTTOM, three full-width rows. The first version floated in
 * the middle of the page with the three side by side, and at 390px "Add a
 * screenshot" wrapped to two lines while "Paste" sat short beside it: three
 * ragged shapes for three equal choices, halfway up a screen, out of reach of
 * a thumb. Rows put them where the hand is and make them look like what they
 * are — the same gesture, three ways in.
 */

import { useState } from 'react'
import { createPortal } from 'react-dom'

import { useCompany } from '../../app/context'
import { Icon, useFocusOnOpen, type IconName } from '../../ui'
import { ACCEPTED, PhotoError, shrinkPage } from '../photos/resize'
import { format } from '../../domain/locale/data/strings'

export interface SourceChooserProps {
  /** The picture, already shrunk. The caller does everything else. */
  readonly onImage: (dataUrl: string) => void | Promise<void>
  /** Text from the clipboard when it holds words rather than a picture. */
  readonly onText?: (text: string) => void | Promise<void>
  readonly onCancel: () => void
  readonly busy?: boolean
}

/** A clipboard item as a data URL, or null when it holds no picture. */
async function clipboardImage(): Promise<string | null> {
  const clipboard = navigator.clipboard as Clipboard & {
    read?: () => Promise<readonly ClipboardItem[]>
  }
  if (typeof clipboard?.read !== 'function') return null
  const items = await clipboard.read()
  for (const item of items) {
    const type = item.types.find((candidate) => candidate.startsWith('image/'))
    if (type === undefined) continue
    const blob = await item.getType(type)
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.onerror = () => reject(new Error('clipboard_unreadable'))
      reader.readAsDataURL(blob)
    })
  }
  return null
}

export function SourceChooser({ onImage, onText, onCancel, busy = false }: SourceChooserProps) {
  const { strings } = useCompany()
  const panel = useFocusOnOpen<HTMLElement>()
  const [problem, setProblem] = useState<string | null>(null)

  const take = (file: File | undefined): void => {
    if (file === undefined) return
    setProblem(null)
    void shrinkPage(file)
      .then((dataUrl) => onImage(dataUrl))
      .catch((cause: unknown) => {
        setProblem(
          cause instanceof PhotoError && cause.field === 'not_an_image'
            ? strings.photo.notAnImage
            : format(strings.photo.failed, {
                reason: cause instanceof Error ? cause.message : String(cause),
              }),
        )
      })
  }

  /** The shape all three choices share: one row, one icon, one tap. */
  const ROW =
    'raised tap-scale flex min-h-tap w-full items-center gap-3 rounded-2xl bg-surface px-4 py-3 text-start text-sm font-semibold'

  const file = (capture: boolean, label: string, icon: IconName) => (
    <label className={ROW}>
      <input
        type="file"
        accept={ACCEPTED}
        {...(capture ? { capture: 'environment' as const } : {})}
        className="sr-only"
        onChange={(event) => {
          const picked = event.target.files?.[0]
          // Cleared, so picking the SAME file twice still fires a change —
          // which is exactly the gesture the duplicate check exists for.
          event.target.value = ''
          take(picked)
        }}
      />
      <Icon name={icon} size={1.15} />
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{label}</span>
    </label>
  )

  /*
   * OUT OF THE SCREEN'S STACKING CONTEXT.
   *
   * `Shell` draws the page inside `<main className="relative z-[1]">`, which
   * makes main a stacking context: a sheet written at `z-50` inside it is
   * sorted among main's own children, and the nav pill — main's sibling at
   * `z-20` — lands on top of the bottom row. That is the trap `CaptureSheet`
   * and `ItemPhoto` already hit, and the one that put the nav over "Save
   * request" in the first version of this screen.
   */
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-0"
      role="dialog"
      aria-modal="true"
      aria-label={strings.requests.addTitle}
      onClick={(event) => {
        // The backdrop only. A tap that lands on the sheet is a choice, not
        // a dismissal.
        if (event.target === event.currentTarget) onCancel()
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onCancel()
      }}
    >
      <section
        ref={panel}
        tabIndex={-1}
        className="glass-solid w-full max-w-[520px] rounded-t-3xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))] outline-none"
      >
        <h2 className="text-sm font-semibold">{strings.requests.addTitle}</h2>
        <p className="mt-1 text-xs opacity-70">{strings.requests.addHint}</p>

        <div className="mt-3 grid gap-2">
          {file(false, strings.requests.addFromPhoto, 'photo')}
          {file(true, strings.requests.addFromCamera, 'camera')}
          <button
            type="button"
            className={ROW}
            onClick={() => {
            setProblem(null)
            void clipboardImage()
              .then(async (dataUrl) => {
                if (dataUrl !== null) return onImage(dataUrl)
                // Words rather than a picture: still an enquiry, just one
                // with no page to zoom into.
                const text = await navigator.clipboard.readText().catch(() => '')
                if (text.trim() === '') {
                  setProblem(strings.requests.clipboardEmpty)
                  return
                }
                return onText?.(text)
              })
              .catch(() => setProblem(strings.requests.clipboardEmpty))
          }}
        >
            <Icon name="clipboard" size={1.15} />
            <span className="min-w-0 flex-1">{strings.requests.addPasted}</span>
          </button>
        </div>

        {busy && (
          <p role="status" className="mt-3 text-xs opacity-70">
            {strings.requests.reading}
          </p>
        )}
        {problem !== null && (
          <p role="alert" className="mt-3 text-xs text-danger">
            {problem}
          </p>
        )}

        <button
          type="button"
          onClick={onCancel}
          className="mt-3 min-h-tap w-full rounded-full px-4 text-sm font-semibold"
        >
          {strings.common.cancel}
        </button>
      </section>
    </div>,
    document.body,
  )
}
