/** What a request's picture offers: its quotation made, or the one it has opened. */
import type { LocaleProfile } from '../../domain/locale/profile'
import { labelInSentence } from '../../domain/locale/profile'
import { format, type UiStrings } from '../../domain/locale/data/strings'
import { liveQuotationFor, type LinkedQuotation } from '../../domain/requests/status'
import type { RequestRecord } from '../../domain/requests/types'

export interface Quoting {
  /** Null while nobody knows which there are. */
  readonly quotations: readonly LinkedQuotation[] | null
  /** Absent while one cannot be made. */
  readonly onQuote?: ((request: RequestRecord) => void) | undefined
  readonly onOpenQuotation: (quotationId: string) => void
}

export interface NextStep {
  readonly label: string
  readonly make: boolean
  readonly go: () => void
}

/** Not while it is still being read: that would make an empty one. */
export function nextStep(request: RequestRecord, { quotations, onQuote, onOpenQuotation }: Quoting, strings: UiStrings, profile: LocaleProfile): NextStep | undefined {
  if (quotations === null) return undefined
  const live = liveQuotationFor(request, quotations)
  if (live !== undefined) return { label: strings.requests.openQuotation, make: false, go: () => onOpenQuotation(live.id) }
  if (onQuote === undefined || request.pages.some((page) => page.reading === 'waiting' || page.details?.state === 'waiting')) return undefined
  return { label: format(strings.requests.createQuotation, { label: labelInSentence(profile, 'quotation') }), make: true, go: () => onQuote(request) }
}
