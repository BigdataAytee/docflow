/**
 * One box of the bank account, saved (§J).
 *
 * THE SAVE THAT COMPLETES THE ACCOUNT SWITCHES IT ON. Only pressing "Save and
 * close" used to, so somebody who filled the boxes and went back had an
 * account that said "Off". Only the completing save does it: an account that
 * was already whole keeps whatever the owner chose, or correcting a digit
 * would undo a switch they had just turned off.
 */

import type { Company } from '../../data/repositories'
import { COUNTRY_CURRENCY } from '../../domain/locale/data/countries'
import {
  ACCOUNT_COUNTRY_KEY,
  validateBankDetails,
} from '../../domain/locale/bank-fields'

/**
 * The currency an account in this country is held in (§J).
 *
 * A lookup, not a rule: `COUNTRY_CURRENCY` is the same table the region
 * picker and the onboarding screen read, and the field set still comes from
 * §J's currency definition. A country nobody has listed falls back to the
 * company's own currency rather than to a guess.
 */
export const currencyForCountry = (country: string, fallback: string): string =>
  COUNTRY_CURRENCY[country.trim().toUpperCase()] ?? fallback

type BankCompany = Pick<
  Company,
  'bankFields' | 'enabledPaymentMethods' | 'currency' | 'localeRegion'
>

const whole = (company: BankCompany, values: Readonly<Record<string, string>>): boolean => {
  const currency = currencyForCountry(
    values[ACCOUNT_COUNTRY_KEY] ?? company.localeRegion,
    company.currency,
  )
  return validateBankDetails({ currency, values }).length === 0
}

export function withBankValue(
  stored: BankCompany,
  kind: string,
  value: string,
): Pick<Company, 'bankFields'> & Partial<Pick<Company, 'enabledPaymentMethods'>> {
  const bankFields = { ...stored.bankFields, [kind]: value }
  const completes = !whole(stored, stored.bankFields) && whole(stored, bankFields)
  return completes
    ? {
        bankFields,
        enabledPaymentMethods: [...new Set([...stored.enabledPaymentMethods, 'bank_transfer'])],
      }
    : { bankFields }
}
