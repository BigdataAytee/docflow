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
 */

import { useCompany } from '../../app/context'
import { format } from '../../domain/locale/data/strings'
import { Sheet } from '../../ui/Sheet'
import { isOrder } from '../../domain/requests/order'
import { titleOf } from '../../domain/requests/title'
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
  // No dismissal: closing it would drop a picture somebody just handed over,
  // and both ways of keeping it are one tap.
  return (
    <Sheet label={strings.requests.duplicateTitle}>
      <p className="text-sm">
        {format(reference === '' ? strings.requests.sameThings : strings.requests.sameReference, { number: isOrder(request) ? titleOf(request) : request.number, reference })}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={onAddToThat}
          className="raised tap-scale min-h-tap flex-1 rounded-full bg-gradient-to-b from-brand-light to-brand px-4 text-sm font-semibold text-white"
        >
          {format(strings.requests.addToThat, { number: isOrder(request) ? titleOf(request) : request.number })}
        </button>
        <button
          type="button"
          onClick={onKeepSeparate}
          className="raised tap-scale min-h-tap flex-1 rounded-full bg-surface px-4 text-sm font-semibold"
        >
          {strings.requests.keepSeparate}
        </button>
      </div>
    </Sheet>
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
  return (
    <Sheet label={strings.requests.whoTitle} onDismiss={onSkip}>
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
    </Sheet>
  )
}
