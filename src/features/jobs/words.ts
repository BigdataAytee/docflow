/** What is said of a job, the same wherever it is said. */
import { format, type UiStrings } from '../../domain/locale/data/strings'
import { type LocaleProfile, label as typeLabel, labelInSentence } from '../../domain/locale/profile'
import type { Work } from '../../domain/requests/orderWork'

type Kind = 'invoice' | 'waybill'

export function saidOf(kind: Kind, work: Work<unknown>, strings: UiStrings, profile: LocaleProfile): string {
  const words = strings.jobs
  const { step, document } = work[kind]
  if (step === 'done') return document === undefined ? words.nothingToGo : format(words.made, { label: typeLabel(profile, kind) })
  if (step === 'part') return words.part
  return format(step === 'started' ? words.started : words.missing, { label: labelInSentence(profile, kind) })
}

/** On an order's row: the first thing it is waiting for, and nothing when that is nothing. */
export function missingFrom(work: Work<unknown> | undefined, strings: UiStrings, profile: LocaleProfile): string | undefined {
  const next = work === undefined || work.finished ? undefined : (['invoice', 'waybill'] as const).find((kind) => work[kind].step !== 'done')
  return next === undefined || work === undefined ? undefined : saidOf(next, work, strings, profile)
}
