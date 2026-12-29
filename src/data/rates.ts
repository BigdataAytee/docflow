/**
 * Today's rates, from a free service that asks for no key and no account
 * (owner, 29 Dec 2026). Nothing of the business is sent. It is asked once
 * while the app is open; where it does not answer, the rate is typed in.
 */
import { PPM } from '../domain/money/money'
import { inTime } from '../web/inTime'

export const RATES_BY = 'https://www.exchangerate-api.com'
export const RATES_FROM = 'https://open.er-api.com/v6/latest/USD'

export interface Rates {
  readonly on: string
  /** Millionths of `home` for one of `currency`, or null where it has none. */
  readonly of: (currency: string, home: string) => number | null
}

let held: { readonly at: number; readonly rates: Rates } | null = null
const A_WHILE_MS = 6 * 60 * 60 * 1000

export async function todaysRates(): Promise<Rates | null> {
  if (held !== null && Date.now() - held.at < A_WHILE_MS) return held.rates
  try {
    const answer = await inTime(fetch(RATES_FROM, { credentials: 'omit', referrerPolicy: 'no-referrer' }).then((said) => (said.ok ? said.json() : null)), 8_000)
    const { rates, time_last_update_unix: when } = (answer ?? {}) as { rates?: Record<string, number>; time_last_update_unix?: number }
    if (rates === undefined || typeof when !== 'number') return null
    const each = (code: string): number => (typeof rates[code] === 'number' && rates[code] > 0 ? rates[code] : 0)
    const made: Rates = {
      on: new Date(when * 1000).toISOString().slice(0, 10),
      of: (currency, home) => {
        const micro = each(currency) === 0 ? 0 : Math.round((each(home) / each(currency)) * PPM)
        return micro > 0 ? micro : null
      },
    }
    held = { at: Date.now(), rates: made }
    return made
  } catch {
    return null
  }
}
