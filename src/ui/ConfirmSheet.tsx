/** "Are you sure?", once. What is issued asks for more: `SayWhy`. */
import { useCompany } from '../app/context'
import { Sheet } from './Sheet'

export interface ConfirmSheetProps {
  readonly title: string
  readonly why: string
  /** What the red button does, in words: never "OK". */
  readonly action: string
  /** It was tried and did not happen. */
  readonly problem?: string
  readonly onConfirm: () => void
  readonly onCancel: () => void
}

export function ConfirmSheet({ title, why, action, problem, onConfirm, onCancel }: ConfirmSheetProps) {
  const { strings } = useCompany()
  return (
    <Sheet label={title} onDismiss={onCancel}>
      <h2 className="text-sm font-semibold">{title}</h2>
      <p className="mt-1 text-xs leading-relaxed opacity-70">{why}</p>
      {problem !== undefined && <p role="alert" className="mt-2 text-sm font-medium text-status-bad">{problem}</p>}
      <button
        type="button"
        onClick={onConfirm}
        className="mt-3 min-h-tap w-full rounded-full px-4 text-sm font-semibold text-status-bad"
      >
        {action}
      </button>
      <button
        type="button"
        onClick={onCancel}
        className="mt-1 min-h-tap w-full rounded-full px-4 text-sm font-semibold"
      >
        {strings.common.cancel}
      </button>
    </Sheet>
  )
}
