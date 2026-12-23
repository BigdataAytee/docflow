/**
 * WHERE THE PICTURE COMES FROM — and nothing else (22 Dec 2026).
 *
 * Every row here is the SAME tap: pick the picture or the file, of any
 * kind. There is no field, no preview and no save, because the picking is
 * the save — everything a form would have asked is worked out in
 * `ingest.ts` the moment the picture lands.
 *
 * They are separate buttons rather than one, for the reason §N already
 * records: a bare file input opens the gallery on one phone and the camera on
 * another, so a trader who photographed the enquiry that morning could not
 * reach the shot. The clipboard is there because on a laptop — and on a
 * phone with a cropped screenshot — that is where the picture already is.
 *
 * On the phone the main route is none of these: the Android share sheet hands
 * the image straight in, and this chooser is what the `+` offers when somebody
 * is already standing in the app.
 *
 * A SHEET AT THE BOTTOM, full-width rows. The first version floated in
 * the middle of the page with the three side by side, and at 390px "Add a
 * screenshot" wrapped to two lines while "Paste" sat short beside it: three
 * ragged shapes for three equal choices, halfway up a screen, out of reach of
 * a thumb. Rows put them where the hand is and make them look like what they
 * are — the same gesture, three ways in.
 */

import { useState } from 'react'

import { useCompany } from '../../app/context'
import { Icon, type IconName } from '../../ui'
import { ACCEPTED } from '../photos/resize'
import { format } from '../../domain/locale/data/strings'
import { Sheet } from '../../ui/Sheet'

export interface SourceChooserProps {
  /** What was chosen, as it is. The caller reads it and does everything else. */
  readonly onFile: (file: File) => void | Promise<void>
  /** Text from the clipboard when it holds words rather than a picture. */
  readonly onText?: (text: string) => void | Promise<void>
  readonly onCancel: () => void
  readonly busy?: boolean
  /** Which page is being read, when there are several. */
  readonly progress?: string | undefined
  /** Another page of an enquiry already here, rather than a new one. */
  readonly adding?: boolean
  /** Why the last picture was refused, said where the tap happened. */
  readonly refused?: string | null
}

/** The picture or file on the clipboard, or null when there is none. */
async function clipboardFile(): Promise<File | null> {
  const clipboard = navigator.clipboard as Clipboard & {
    read?: () => Promise<readonly ClipboardItem[]>
  }
  if (typeof clipboard?.read !== 'function') return null
  for (const item of await clipboard.read()) {
    const type = item.types.find((candidate) => !candidate.startsWith('text/'))
    if (type !== undefined) return new File([await item.getType(type)], '', { type })
  }
  return null
}

export function SourceChooser({
  onFile,
  onText,
  onCancel,
  busy = false,
  progress,
  adding = false,
  refused = null,
}: SourceChooserProps) {
  const { strings } = useCompany()
  const title = adding ? strings.requests.addPage : strings.requests.addTitle
  const [problem, setProblem] = useState<string | null>(null)

  const take = (file: File | undefined): void => {
    if (file === undefined) return
    setProblem(null)
    // Nothing is refused for its kind. What reaches here is a file that could
    // not be opened at all: one still in the cloud, or no room to keep it.
    void Promise.resolve(onFile(file)).catch((cause: unknown) =>
      setProblem(
        format(strings.requests.fileFailed, {
          reason: cause instanceof Error ? cause.message : String(cause),
        }),
      ),
    )
  }

  /** The shape every choice shares: one row, one icon, one tap. */
  const ROW =
    'raised tap-scale flex min-h-tap w-full items-center gap-3 rounded-2xl bg-surface px-4 py-3 text-start text-sm font-semibold'

  const file = (from: 'photos' | 'camera' | 'files', label: string, icon: IconName) => (
    <label className={ROW}>
      <input
        type="file"
        disabled={busy}
        {...(from === 'files' ? {} : { accept: ACCEPTED })}
        {...(from === 'camera' ? { capture: 'environment' as const } : {})}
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

  return (
    <Sheet label={title} onDismiss={onCancel}>
      <h2 className="text-sm font-semibold">{title}</h2>
      <p className="mt-1 text-xs opacity-70">{strings.requests.addHint}</p>

      <div className="mt-3 grid gap-2">
        {file('photos', strings.requests.addFromPhoto, 'photo')}
        {file('files', strings.requests.addFromFile, 'file-invoice')}
        {file('camera', strings.requests.addFromCamera, 'camera')}
        <button
          type="button"
          className={ROW}
          onClick={() => {
            setProblem(null)
            void clipboardFile()
              .then(async (file) => {
                if (file !== null) return take(file)
                // Words rather than a picture: still an enquiry, just one
                // with no picture to zoom into.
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
          {progress ?? strings.requests.reading}
        </p>
      )}
      {(problem ?? refused) !== null && (
        <p role="alert" className="mt-3 text-xs text-status-bad">
          {problem ?? refused}
        </p>
      )}

      <button
        type="button"
        onClick={onCancel}
        className="mt-3 min-h-tap w-full rounded-full px-4 text-sm font-semibold"
      >
        {strings.common.cancel}
      </button>
    </Sheet>
  )
}
