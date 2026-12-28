/** An amount as it is written out on a bill, in English: whole numbers all the way (Rule #3). */
import { minorUnitsFor } from '../locale/bank-fields'
import type { Money } from './money'

const SMALL = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen']
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety']
const GROUPS = ['', ' Thousand', ' Million', ' Billion', ' Trillion']

const under100 = (n: number): string => (n < 20 ? (SMALL[n] ?? '') : [TENS[Math.floor(n / 10)], SMALL[n % 10]].filter(Boolean).join(' '))
const under1000 = (n: number): string =>
  [n >= 100 ? `${SMALL[Math.floor(n / 100)]} Hundred` : '', under100(n % 100)].filter(Boolean).join(' and ')

export function numberInWords(n: number): string {
  if (n === 0) return 'Zero'
  const groups: string[] = []
  for (let left = n, at = 0; left > 0; left = Math.floor(left / 1000), at += 1) {
    const here = left % 1000
    if (here > 0) groups.unshift(`${under1000(here)}${GROUPS[at] ?? ''}`)
  }
  const last = n % 1000
  // One Thousand and Five, but One Thousand, One Hundred and Five.
  return groups.length > 1 && last > 0 && last < 100 ? `${groups.slice(0, -1).join(', ')} and ${groups.at(-1)}` : groups.join(', ')
}

/** What each is called when it is written out; any other goes by its code. */
const NAMES: Readonly<Record<string, readonly [string, string]>> = {
  NGN: ['naira', 'kobo'],
  GHS: ['cedis', 'pesewas'],
  KES: ['shillings', 'cents'],
  USD: ['dollars', 'cents'],
  GBP: ['pounds', 'pence'],
  EUR: ['euros', 'cents'],
}

/** Null for one it could not write out truthfully. */
export function amountInWords({ currency, minor }: Money): string | null {
  if (minor < 0 || !Number.isSafeInteger(minor)) return null
  const scale = minorUnitsFor(currency)
  const [whole, part] = NAMES[currency] ?? [currency, '']
  const rest = minor % scale
  if (rest > 0 && part === '') return null
  return `${numberInWords(Math.floor(minor / scale))} ${whole}${rest === 0 ? '' : `, ${numberInWords(rest)} ${part}`} only.`
}
