/** Saving one box of the bank account (§J). */
import { describe, expect, it } from 'vitest'

import { withBankValue } from './bankAccount'

const company = (bankFields: Record<string, string>, enabledPaymentMethods: string[] = []) => ({
  bankFields,
  enabledPaymentMethods,
  currency: 'NGN',
  localeRegion: 'NG',
})
const TWO = { bank_name: 'GTBank', account_number: '0123456789' }
const ALL = { ...TWO, account_name: 'Sola Ventures' }

describe('withBankValue', () => {
  it('keeps every other box', () => {
    expect(withBankValue(company(TWO), 'account_name', 'Sola Ventures').bankFields).toEqual(ALL)
  })

  it('switches the account on with the save that completes it', () => {
    expect(withBankValue(company(TWO), 'account_name', 'Sola Ventures').enabledPaymentMethods).toEqual([
      'bank_transfer',
    ])
  })

  it('leaves a half-filled account off, and one switched off stays off', () => {
    expect(withBankValue(company({}), 'bank_name', 'GTBank')).not.toHaveProperty('enabledPaymentMethods')
    expect(withBankValue(company(ALL), 'bank_name', 'Zenith')).not.toHaveProperty('enabledPaymentMethods')
  })
})
