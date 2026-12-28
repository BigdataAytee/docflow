/**
 * How the money arrived, in words (§J, §S).
 *
 * §E stores a method as a token — `bank_transfer` — because a stored value has
 * to mean the same thing in every language and outlive any wording change. The
 * owner must never SEE that token, so the one place it is turned into words is
 * here, and every screen that shows or offers a method goes through it.
 *
 * An unknown token is shown as itself rather than hidden: a payment recorded
 * by a provider this build has no word for is still money, and dropping the
 * method would lose evidence (§V).
 */

import type { UiStrings } from '../../domain/locale/data/strings'
import { PROVIDERS, type ProviderId } from '../../domain/payments/providers'

export interface PaymentMethod {
  readonly id: string
  readonly name: string
}

/**
 * The methods that need nothing installed to be true (§J, §N).
 *
 * §J lists five — "Bank transfer, Paystack, Flutterwave, cash on delivery,
 * PayPal". Two of them are arrangements between the owner and their customer
 * and work the moment they are switched on; the other three are provider
 * integrations that arrive with §U in Phase 5, and a row offering one before
 * the provider exists would be a promise the build cannot keep.
 *
 * CASH ON DELIVERY had been left out with them, and it does not belong with
 * them: it needs no provider, §I prints it ("cash listed separately"), and it
 * is how a large share of Nigerian deliveries are actually paid for. It was
 * absent because the list was written around bank fields, not because
 * anything was missing to support it.
 */
export const ALWAYS_AVAILABLE = ['bank_transfer', 'cash_on_delivery'] as const

export function methodName(strings: UiStrings, id: string): string {
  switch (id) {
    case 'bank_transfer':
      return strings.settings.bankTransfer
    case 'cash_on_delivery':
      return strings.settings.cashOnDelivery
    default: {
      /*
       * §J'S LINK PROVIDERS, BY NAME (Rule #4).
       *
       * A pasted link's provider id lives in `enabledPaymentMethods` like any
       * other method, so it reaches here — and the fallback below printed it
       * raw. `paystack_page` went onto a customer's invoice under OTHER
       * PAYMENT METHODS: a database token on a piece of paper, which is the
       * exact bug `bank_transfer` was already fixed for once.
       */
      const provider = PROVIDERS[id as ProviderId]
      return provider?.name ?? id
    }
  }
}

/**
 * How money that has come in was paid. Cash over the counter is cash: only the
 * offer to pay the driver is called cash on delivery.
 */
export const paidBy = (strings: UiStrings, id: string): string => (id === 'cash_on_delivery' ? strings.settings.cash : methodName(strings, id))

/**
 * The methods a payment may be recorded under.
 *
 * The list never empties. An owner who has switched everything off still has
 * money in the till, and an empty picker would block recording it (Rule #1) —
 * so what §J always supports is offered regardless.
 */
export function availableMethods(
  enabled: readonly string[],
  strings: UiStrings,
): PaymentMethod[] {
  const chosen = ALWAYS_AVAILABLE.filter((id) => enabled.includes(id))
  const ids = chosen.length === 0 ? ALWAYS_AVAILABLE : chosen
  return ids.map((id) => ({ id, name: paidBy(strings, id) }))
}
