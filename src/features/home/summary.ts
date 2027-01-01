/**
 * THE LINE AT THE TOP OF HOME: two sentences at most, the most urgent first, said
 * as a person would (owner, 1 Jan 2027). Most days it is all that is read, so it
 * never says all is well while anything it goes by is not known.
 */
import type { Amounts, Standing, Waiting } from '../../app/standing'
import { type UiStrings, format } from '../../domain/locale/data/strings'
import type { LocaleProfile } from '../../domain/locale/profile'
import { labelInSentence } from '../../domain/locale/profile'
import { formatMoneyCompact } from '../customers/formatMoney'

/** Where a line, a figure or a sentence goes: the list it was counted from. */
export type Place = 'today' | 'tomorrow' | 'due' | 'late' | 'unquoted' | 'toBill' | 'unanswered' | 'toDeliver' | 'overdue' | 'owing' | 'received' | 'receivedToday' | 'first'
export interface Sentence {
  readonly text: string
  readonly to?: Place
}

export const countOf = (waiting: Waiting | null): number => waiting?.ids.size ?? 0
/** `₦1.2M and $500`: one currency is never added to another. */
export const amountsIn = (amounts: Amounts | null, strings: UiStrings): string =>
  [...(amounts?.values() ?? [])].filter(({ minor }) => minor !== 0).map((amount) => formatMoneyCompact(amount)).join(strings.home.and)

export function summaryOf(standing: Standing, strings: UiStrings, profile: LocaleProfile, isHidden = false): readonly Sentence[] {
  const words = strings.home.summary
  if (standing.isNew) return [{ text: format(words.first, { bill: labelInSentence(profile, 'invoice') }), to: 'first' }]
  const some = (count: number, [one, many]: readonly [string, string], to: Place): readonly Sentence[] =>
    count === 0 ? [] : [{ text: format(count === 1 ? one : many, { n: words.numbers[count] ?? String(count) }), to }]
  const sum = (amounts: Amounts | null, sentence: string, to: Place): readonly Sentence[] => {
    const amount = amountsIn(amounts, strings)
    return amount === '' ? [] : [{ text: format(sentence, { amount: isHidden ? strings.home.someMoney : amount }), to }]
  }
  const owed = sum(standing.owed, words.owed, 'owing')
  const urgent = [
    ...some(countOf(standing.dueToday), words.dueToday, 'today'),
    ...some(countOf(standing.dueTomorrow), words.dueTomorrow, 'tomorrow'),
    ...some(countOf(standing.late), words.late, 'late'),
    ...sum(standing.owedLate, words.overdue, 'overdue'),
  ]
  // One that has a day is said by its day, and not again as one of the rest.
  const dated = countOf(standing.dueToday) + countOf(standing.dueTomorrow) + countOf(standing.late)
  const rest = [
    ...some(countOf(standing.toDeliver), words.toDeliver, 'toDeliver'),
    ...some(countOf(standing.toBill), words.toBill, 'toBill'),
    ...some(countOf(standing.unquoted) - dated, words.unquoted, 'unquoted'),
    ...owed,
    ...some(countOf(standing.unanswered), words.unanswered, 'unanswered'),
  ]
  if (urgent.length > 0) return [...urgent, ...(standing.owedLate?.size ? [] : owed), ...rest.filter((each) => !owed.includes(each))].slice(0, 2)
  const isKnown = [standing.unquoted, standing.toDeliver, standing.owed].every((each) => each !== null)
  if (rest.length > 0) return [...(isKnown ? [{ text: words.calm }] : []), ...rest].slice(0, isKnown ? 2 : 1)
  return isKnown ? [{ text: words.clear }] : []
}
