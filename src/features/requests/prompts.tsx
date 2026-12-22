/**
 * THE ONLY TWO THINGS THE INBOX EVER ASKS (22 Dec 2026).
 *
 * Both are questions, not forms: a sentence and some buttons, answerable with
 * one tap and dismissable without consequence. Neither has a field in it.
 *
 *  · The repeated reference. The app cannot know whether page two of an
 *    enquiry and a second enquiry quoting the same tender are the same thing.
 *    Only the owner knows, so only the owner is asked — and never silently
 *    doubled, never silently blocked.
 *  · Who it is from, asked ONLY when nothing on the picture named anybody. A
 *    request with no customer cannot be quoted to anyone, which is the single
 *    case where the app genuinely cannot carry on by itself.
 *
 * Everything else the reader could not work out stays blank. A blank never
 * blocks anything and is never worth a question.
 *
 * `PageZoom` lives here too: not a question, but the same shape — an overlay
 * that has to take focus when it opens and hand it back when it goes.
 */

import { createPortal } from 'react-dom'

import { useCompany } from '../../app/context'
import { useFocusOnOpen } from '../../ui'
import { format } from '../../domain/locale/data/strings'
import type { NameOption } from './ingest'
import type { RequestRecord } from '../../domain/requests/types'

export function DuplicateReferencePrompt({
  request,
  reference,
  onAddToThat,
  onKeepSeparate,
}: {
  readonly request: RequestRecord
  readonly reference: string
  readonly onAddToThat: () => void
  readonly onKeepSeparate: () => void
}) {
  const { strings } = useCompany()
  const panel = useFocusOnOpen<HTMLElement>()
  return (
    <section
      ref={panel}
      tabIndex={-1}
      role="alertdialog"
      className="glass-solid rounded-2xl p-4 outline-none"
      aria-label={strings.requests.duplicateTitle}
    >
      <p className="text-sm">
        {format(strings.requests.sameReference, { number: request.number, reference })}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={onAddToThat}
          className="raised tap-scale min-h-tap flex-1 rounded-full bg-gradient-to-b from-brand-light to-brand px-4 text-sm font-semibold text-white"
        >
          {format(strings.requests.addToThat, { number: request.number })}
        </button>
        <button
          type="button"
          onClick={onKeepSeparate}
          className="raised tap-scale min-h-tap flex-1 rounded-full bg-surface px-4 text-sm font-semibold"
        >
          {strings.requests.keepSeparate}
        </button>
      </div>
    </section>
  )
}

export function WhoPrompt({
  options,
  onChoose,
  onSkip,
}: {
  readonly options: readonly NameOption[]
  readonly onChoose: (option: NameOption) => void
  readonly onSkip: () => void
}) {
  const { strings } = useCompany()
  const panel = useFocusOnOpen<HTMLElement>()
  return (
    <section
      ref={panel}
      tabIndex={-1}
      className="glass-solid rounded-2xl p-4 outline-none"
      aria-label={strings.requests.whoTitle}
    >
      <p className="text-sm font-semibold">{strings.requests.whoTitle}</p>
      <ul className="mt-3 space-y-2">
        {options.map((option) => (
          <li key={`${option.customerId ?? 'read'}-${option.name}`}>
            <button
              type="button"
              onClick={() => onChoose(option)}
              className="raised tap-scale min-h-tap w-full rounded-full bg-surface px-4 text-start text-sm font-semibold"
            >
              {option.name}
            </button>
          </li>
        ))}
      </ul>
      {/*
        LEAVING IT BLANK IS AN ANSWER. The question exists because a quotation
        needs somebody to be for — not because the record does.
      */}
      <button
        type="button"
        onClick={onSkip}
        className="mt-3 min-h-tap w-full rounded-full px-4 text-sm font-semibold"
      >
        {strings.requests.whoLater}
      </button>
    </section>
  )
}

/**
 * ONE PAGE OF AN ENQUIRY, AT FULL SIZE.
 *
 * The picture is the document somebody comes back to: the thumbnail is a
 * reminder, this is the reference. Its own component so the close button
 * exists when focus is handed to it — mounting the hook with the overlay
 * rather than with the screen behind it is the whole reason this is not
 * three lines inside `RequestDetail`.
 */
export function PageZoom({ src, onClose }: { readonly src: string; readonly onClose: () => void }) {
  const { strings } = useCompany()
  const closer = useFocusOnOpen<HTMLButtonElement>()
  /*
   * OUT OF THE SCREEN'S STACKING CONTEXT, like every other overlay here.
   *
   * `Shell` draws the page inside `<main className="relative z-[1]">`, which
   * makes main a stacking context: `z-50` written INSIDE it is sorted among
   * main's own children and the whole of main still sits at 1. The demo
   * banner, a sibling of main, then paints over the picture — a browser
   * reported the banner as the thing on top of the close button, while jsdom,
   * which has neither paint order nor hit testing, called the test green.
   * `CaptureSheet` and `ItemPhoto` hit this same wall; the portal is the
   * answer there too.
   */
  return createPortal(
    <div
      // A TOKEN, not a literal: a hardcoded black cannot follow the theme,
      // and §F's sweep refuses one anywhere in the UI. (It reads the file as
      // text, so naming the old class here would trip it too — the same "a
      // mention reads as a use" trap CLAUDE.md records.)
      className="fixed inset-0 z-50 grid place-items-center bg-navy/45 p-4"
      role="dialog"
      aria-label={strings.requests.pages}
      onClick={onClose}
      onKeyDown={(event) => {
        // A way out that is not a tap. The walk found this open with no key
        // that closed it and no control inside it: a reader could enter the
        // picture and have no way out of it.
        if (event.key === 'Escape') onClose()
      }}
    >
      <button
        ref={closer}
        type="button"
        onClick={onClose}
        /*
         * z-10 IS THE POINT OF THIS LINE.
         *
         * The picture is a later sibling, so without a layer of its own the
         * close button sits under it and a full-width screenshot hides the
         * only way out. jsdom could not see that — the control was in the
         * document, named, focused and completely invisible on the screen,
         * and the test was green. A browser found it.
         */
        className="raised tap-scale absolute end-4 top-[max(1rem,env(safe-area-inset-top))] z-10 min-h-tap rounded-full bg-surface px-4 text-sm font-semibold"
      >
        {strings.requests.pageClose}
      </button>
      <img src={src} alt={strings.requests.pages} className="max-h-full max-w-full" />
    </div>,
    document.body,
  )
}
