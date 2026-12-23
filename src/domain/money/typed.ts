/**
 * An amount in a box: what a person typed, and what to put back.
 *
 * Four boxes each multiplied by 100 themselves. In a currency with no
 * decimals (CFA francs, Uganda shillings) that stored a payment of 5,000 as
 * 500,000, and in every currency "5,000" with its comma was not a number.
 */

import { minorUnitsFor } from '../locale/bank-fields'
import { parseAmount } from './parse'

/** Minor units, or null when it is not an amount in this currency. */
export const typedMinor = (text: string, currency: string): number | null =>
  parseAmount(text, { scale: minorUnitsFor(currency) })

export const minorAsTyped = (minor: number, currency: string): string =>
  String(minor / minorUnitsFor(currency))
