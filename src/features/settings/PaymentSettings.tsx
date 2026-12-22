/**
 * Settings → How you get paid (§J, §G, Rule #1).
 *
 * "One definition per currency, read by both the settings form and the PDF."
 * The form renders from `fieldsFor`, and `paymentBoxRows` renders the printed
 * box from the same definition — so they cannot drift, and no field can be
 * invented for a country that lacks it.
 *
 * THE FORM IS NOW BEHIND "ADD", which is what the screen was always saying
 * and never doing. It opened with three empty bank fields at the top — a form
 * nobody had asked for, above a list of methods where the actual decision
 * lives — so an owner who only wanted cash on delivery still had to scroll
 * past somebody else's bank account. The fields belong to the method, and
 * they come out when the method does.
 *
 * AND THE COUNTRY IS THE FIRST QUESTION IN IT. §J keys the field set to the
 * CURRENCY, which is right — the definition is about the account, not the
 * business — but "NGN" is not what anybody knows about their own bank. They
 * know it is a Nigerian account. So the form asks for the country and
 * resolves the currency from it, and the field set underneath is §J's, for
 * that currency, unchanged. Nothing here invents a banking rule: an unlisted
 * market still falls through to `currencyDefinition`'s generic set.
 *
 * The country is PRE-ANSWERED from the business's own region, because the app
 * already knows it and Rule #1 forbids asking again. It sits at the top of
 * the form where it can be changed — a Nigerian business holding a sterling
 * account picks the United Kingdom and the fields become Bank · Sort code ·
 * Account number · Account name, with a line saying so (§J's "switching
 * currency re-renders the fields and says so").
 */

import { useMemo, useState } from 'react'

import { useCompany } from '../../app/context'
import { type UiStrings, format } from '../../domain/locale/data/strings'
import { fieldsFor, validateBankDetails } from '../../domain/locale/bank-fields'
import { COUNTRY_CURRENCY, countriesByName, countryName } from '../../domain/locale/data/countries'
import type { BankField } from '../../domain/locale/data/currencies'
import { Icon, type IconName } from '../../ui'
import { PaymentLinkSection } from './PaymentLinkSection'
import type { SavedPaymentLink } from '../../domain/payments/links'

/** Fixed to the method, like every other icon pairing in the app (§F). */
const METHOD_ICONS: Readonly<Record<string, IconName>> = {
  bank_transfer: 'building',
  cash_on_delivery: 'cash',
}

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

/**
 * What a row says under the method's name.
 *
 * Bank transfer shows the live account (§J); cash on delivery shows the one
 * line that explains what it means for the customer. Never a status word —
 * the word on the right already says whether it is on, and a row that says
 * "On" twice has spent its second line saying nothing.
 *
 * A METHOD THIS DOES NOT KNOW GETS NO LINE, rather than somebody else's. The
 * line is read out as part of the row now, so a card method arriving in
 * Phase 5 inheriting "Pay the driver" would be a sentence spoken aloud that
 * is not true.
 */
function sublabelFor(
  id: string,
  fields: readonly BankField[],
  values: Readonly<Record<string, string>>,
  strings: UiStrings,
): string {
  if (id === 'cash_on_delivery') return strings.settings.cashOnDeliveryHint
  if (id !== 'bank_transfer') return ''

  const filled = fields.map((field) => values[field.kind]?.trim()).filter((value) => value)
  return filled.length === 0 ? strings.settings.noAccountYet : filled.join(' · ')
}

export interface PaymentMethodState {
  readonly id: string
  readonly name: string
  readonly enabled: boolean
}

export interface PaymentSettingsProps {
  /** The business's own currency, and the fallback for an unlisted country. */
  readonly currency: string
  /** The business's country, which pre-answers the account's (§G, Rule #1). */
  readonly region: string
  /** Where the account is held, when the owner has said (§J). */
  readonly accountCountry?: string
  /** True when the currency changed since these fields were last filled (§J). */
  readonly currencyJustChanged?: boolean
  readonly bankValues: Readonly<Record<string, string>>
  readonly methods: readonly PaymentMethodState[]
  readonly onBankValue: (kind: string, value: string) => void
  readonly onAccountCountry: (country: string) => void
  readonly onToggleMethod: (id: string, next: boolean) => void
  /** §J's pasted links. Absent hides the section entirely. */
  readonly paymentLinks?: readonly SavedPaymentLink[]
  /**
   * Every id switched on, links included (§J).
   *
   * Separate from `methods` on purpose: that list is what the screen DRAWS
   * as rows, and this is what the company has actually enabled. A link
   * provider appears in the second and never in the first.
   */
  readonly enabledMethodIds?: readonly string[]
  readonly onPaymentLinks?: (links: readonly SavedPaymentLink[]) => void
}

/**
 * The account form, which only exists once somebody has asked for it.
 *
 * Kept as its own component so the list above it stays readable, and so the
 * country → currency → fields chain is one thing to look at rather than three
 * conditionals threaded through a longer render.
 */
function AccountDetails({
  country,
  currency,
  fields,
  values,
  problems,
  showsProblem,
  onValue,
  onTouch,
  onCountry,
  onDone,
  enabled,
  onToggle,
}: {
  country: string
  currency: string
  fields: readonly BankField[]
  values: Readonly<Record<string, string>>
  problems: readonly { kind: string; message: string }[]
  showsProblem: (kind: string) => boolean
  onValue: (kind: string, value: string) => void
  onTouch: (kind: string) => void
  onCountry: (country: string) => void
  onDone: () => void
  /**
   * The switch, when there is already an account for it to switch (§J).
   *
   * Absent on the first fill, and that is the point: finishing the form is
   * what switches the method on the first time, so a switch reading "Off"
   * above a button that is about to turn it on would be the screen arguing
   * with itself. Once the account exists, this is the only thing that
   * changes it, and `onDone` no longer touches it at all.
   */
  enabled?: boolean
  onToggle?: (next: boolean) => void
}) {
  const { strings } = useCompany()
  // Built once: 240-odd names through a collator is not work to repeat on
  // every keystroke in the fields below.
  const countries = useMemo(() => countriesByName(), [])

  return (
    <div className="space-y-3 border-t border-ink/10 p-4">
      {/*
        THE COUNTRY FIRST, because it is what decides everything under it.
        Pre-answered from the business's region, so the common case is a
        glance rather than an answer (Rule #1).
      */}
      <label className="block">
        <span className="mb-1 block text-xs font-medium opacity-70">
          {strings.settings.accountCountry}
        </span>
        <select
          value={country}
          onChange={(event) => onCountry(event.target.value)}
          aria-label={strings.settings.accountCountry}
          className="sunken min-h-tap w-full rounded-lg px-3 text-sm"
        >
          {/* The NAME, not the code — the same source the region picker reads. */}
          {countries.map(({ code, name }) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </select>
        <span className="mt-1 block text-xs opacity-70">
          {strings.settings.accountCountryHint}
        </span>
      </label>

      {/*
        §J: "switching currency re-renders the fields and says so." Said as a
        statement about the fields below rather than as an alert, because
        nothing has gone wrong — the form has simply become the right one.

        THE COUNTRY LEADS, and no preposition follows it. "banks in {country}"
        printed "banks in United Kingdom" on the phone — the article is part
        of a handful of English names (the United Kingdom, the Netherlands,
        the Philippines) and of nothing else, and carrying an article table
        for 240 countries would be inventing linguistic data in every
        language §D has to be translated into. Leading with the name and
        pointing back at it with "there" is correct for every one of them.
      */}
      <p className="text-xs opacity-70" data-fields-for={currency}>
        {format(strings.settings.accountFieldsFollowCountry, {
          country: countryName(country),
        })}
      </p>

      {/* Rendered from the §J definition — never a hand-written form. */}
      {fields.map((field) => {
        const found = problems.find((problem) => problem.kind === field.kind)
        const problem = found !== undefined && showsProblem(field.kind) ? found : undefined
        return (
          <label key={field.kind} className="block">
            <span className="mb-1 block text-xs font-medium opacity-70">{field.label}</span>
            <input
              // Always text: leading zeroes are significant (§K).
              type="text"
              inputMode="text"
              value={values[field.kind] ?? ''}
              onChange={(event) => onValue(field.kind, event.target.value)}
              // On BLUR rather than on the first keystroke: a field is not
              // wrong while it is still being filled in.
              onBlur={() => onTouch(field.kind)}
              aria-label={field.label}
              aria-invalid={problem !== undefined}
              className="sunken min-h-tap w-full rounded-lg px-3 text-sm"
            />
            {problem !== undefined && (
              // Beside the field, input retained — never a shake, never red
              // alone (§K).
              <span className="mt-1 block text-xs text-status-warn">{problem.message}</span>
            )}
          </label>
        )
      })}

      {/*
        THE SWITCH, BESIDE WHAT IT SWITCHES (§J) — the same control, in the
        same place, as every payment link below this card has.

        It replaces the chip that used to sit in the row. A chip there was a
        second tap target beside the one that opens this form, which is the
        mis-tap `PaymentLinkSection` wrote "ONE ROW, ONE TAP TARGET" about:
        with an account saved, the row carried a pencil AND a chip, and the
        two of them took up 100px of a row whose whole job was to be tapped.
      */}
      {enabled !== undefined && onToggle !== undefined && (
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          onClick={() => onToggle(!enabled)}
          className="flex min-h-tap w-full items-center justify-between gap-3 rounded-xl bg-ink/[0.04] px-3 text-start text-xs font-medium"
        >
          {strings.settings.printOnInvoices}
          <span
            aria-hidden
            className={`grid h-6 w-10 shrink-0 items-center rounded-full px-0.5 motion-safe:transition-colors ${
              enabled ? 'bg-status-good' : 'bg-ink/20'
            }`}
          >
            <span
              className={`block size-5 rounded-full bg-surface motion-safe:transition-transform ${
                enabled ? 'translate-x-4' : ''
              }`}
            />
          </span>
        </button>
      )}

      {/*
        SAVE AND CLOSE, although every keystroke has already been saved.

        The writes are immediate — this is settings, and a draft of a setting
        is a thing to lose — so the button commits nothing. It exists because
        a form with no way out is a form people stay stuck in, and because
        "done" is the word somebody is looking for when they have finished
        typing. Saying "Save and close" rather than "Close" is honest: it
        does close, and by then it is saved.
      */}
      <button
        type="button"
        onClick={onDone}
        className="raised tap-scale min-h-tap w-full rounded-xl bg-gradient-to-b from-brand-light to-brand px-4 text-sm font-semibold text-white"
      >
        {strings.settings.saveAccount}
      </button>
    </div>
  )
}

export function PaymentSettings({
  currency,
  region,
  accountCountry,
  currencyJustChanged = false,
  bankValues,
  methods,
  onBankValue,
  onAccountCountry,
  onToggleMethod,
  paymentLinks = [],
  /*
   * Defaulted FROM `methods`, so a caller that has not been taught about
   * links still gets the right answer for the rows it does draw. The screen
   * passes the company's real list.
   */
  enabledMethodIds = methods.filter((method) => method.enabled).map((method) => method.id),
  onPaymentLinks,
}: PaymentSettingsProps) {
  const { strings } = useCompany()

  /*
   * ONE QUESTION, AND IT IS THE COUNTRY.
   *
   * §J keys its table to the CURRENCY, which is the right key for a lookup
   * and the wrong question for a person: nobody knows their account as "an
   * NGN account", they know it is a Nigerian one. So the screen asks where
   * the bank is and resolves the currency from it, and §J's definition —
   * unchanged, still the only source of field sets — does the rest.
   *
   * THE ACCOUNT'S COUNTRY IS NOT THE BUSINESS'S CURRENCY. Conflating them is
   * what made this confusing: what a business PRICES in and where its money
   * LANDS are two facts, and a Nigerian business billing in sterling has
   * both. `currency` stays what documents are priced in and is touched by
   * nothing here; it serves only as the fallback for a country nobody has
   * listed a currency for.
   *
   * Pre-answered from the business's own region, because the app already
   * knows it and Rule #1 forbids asking twice. Changing it re-renders the
   * fields and says so, which is §J's own requirement.
   */
  const country = accountCountry ?? region
  const accountCurrency = currencyForCountry(country, currency)
  const fields = fieldsFor(accountCurrency)
  const problems = validateBankDetails({ currency: accountCurrency, values: bankValues })
  /*
   * EVERYTHING SWITCHED ON, links included.
   *
   * This counted `methods`, which draws bank transfer and cash on delivery
   * and never a link provider — so the header read "None switched on yet"
   * over a Paystack row showing On. The third time on this feature that one
   * half of a screen asked a list that could not contain the answer.
   */
  const enabledCount = enabledMethodIds.length

  const bankTransferOn = methods.some(
    (method) => method.id === 'bank_transfer' && method.enabled,
  )
  const hasDetails = fields.some((field) => (bankValues[field.kind] ?? '').trim() !== '')

  /*
   * OPEN WHEN THERE IS SOMETHING TO FIX, shut otherwise.
   *
   * A method switched on with no account behind it is a promise with nothing
   * behind it, so that case opens the form rather than leaving somebody to
   * find the row and tap it. Everything else starts closed: the list is the
   * screen, and the form is what one of its rows opens.
   */
  const [openForm, setOpenForm] = useState<boolean>(() => bankTransferOn && !hasDetails)
  /*
   * WHETHER THERE WAS AN ACCOUNT WHEN THIS FORM OPENED, and not whether
   * there is one now.
   *
   * It decides which of the two ways to switch bank transfer on is in play,
   * and they must never both be:
   *
   *  · NO ACCOUNT YET — the switch is not drawn, and finishing the form is
   *    what switches the method on. Somebody who typed in their account and
   *    pressed "Save and close" has said what they want, and sending them
   *    back to find a control is asking a question they already answered.
   *  · AN ACCOUNT ALREADY — the switch is drawn, reading the real state, and
   *    it is the only thing that changes it. Saving must not quietly undo
   *    somebody who has just switched the method OFF, which is exactly what
   *    an unconditional "finishing switches it on" would do.
   *
   * Taken from `hasDetails` as the form OPENS, because `hasDetails` becomes
   * true halfway through typing — a switch that appeared under somebody's
   * fingers mid-form, reading "Off", above a button about to turn it on, is
   * the screen arguing with itself.
   */
  const [hadAccount, setHadAccount] = useState<boolean>(() => hasDetails)

  /*
   * WHEN A MISSING FIELD BECOMES A PROBLEM (§K).
   *
   * This screen used to greet a new owner with "Bank is needed. Account
   * number is needed. Account name is needed." before they had typed
   * anything — three red lines for the offence of having just arrived. An
   * untouched settings screen is EMPTY, not invalid; nothing is wrong yet
   * because nothing has been claimed yet.
   *
   * Two things turn an empty field into a real problem, and both are the
   * owner saying something: they touched it and left it empty, or they
   * switched bank transfer on — which tells customers to pay into an account.
   *
   * §K is unchanged either way: the message sits beside the field and nothing
   * typed is ever cleared. What changes is only WHEN it appears.
   */
  const [touched, setTouched] = useState<ReadonlySet<string>>(() => new Set())
  const showsProblem = (kind: string) => bankTransferOn || touched.has(kind)

  return (
    <section className="space-y-4 px-4 py-4">
      <header>
        <h1 className="text-lg font-bold">{strings.settings.howYouGetPaid}</h1>
        <p className="text-xs opacity-70">
          {enabledCount === 0
            ? strings.settings.noMethodsYet
            : format(strings.settings.methodsOn, { count: enabledCount })}
        </p>
      </header>

      {currencyJustChanged && (
        <p role="status" className="rounded-2xl bg-status-info-tint p-3 text-xs text-status-info">
          {strings.settings.currencyChanged}
        </p>
      )}

      <p className="px-1 text-xs font-bold uppercase tracking-wide ">
        {strings.settings.paymentMethods}
      </p>
      <ul className="glass-solid divide-y divide-ink/10 overflow-hidden rounded-2xl">
        {methods.map((method) => {
          /*
           * ONE ROW, ONE TAP TARGET — the rule the nine rows below these two
           * already follow, now true for all eleven.
           *
           * These two were the odd ones on their own screen: a 50x44 pill in
           * a row that was not a button, beside nine full-width rows with a
           * chevron on the end. Switched on, bank transfer carried TWO pills
           * side by side — a pencil and a chip — which is the mis-tap
           * `PaymentLinkSection`'s own comment warns about: two competing
           * targets in one row is how somebody switches a method off while
           * reaching for its details.
           *
           * Same layout as a provider row, and the same grammar:
           *
           *  · A CHEVRON MEANS THERE IS SOMETHING BEHIND THIS. Bank transfer
           *    has an account, so its row opens it and the switch lives in
           *    there, beside the thing it switches.
           *  · NO CHEVRON MEANS THE ROW IS THE ANSWER. Cash on delivery holds
           *    nothing — there is no form to open and nothing to fill in — so
           *    its row IS the switch, at the full width of the row, and it
           *    stays one tap. Giving it a panel to open for the sake of
           *    symmetry would be a tap added to a yes/no question (Rule #1).
           */
          const opensAccount = method.id === 'bank_transfer'
          const subtitle = sublabelFor(method.id, fields, bankValues, strings)
          /*
           * THE STATE IN A WORD, read rather than tapped — and the same three
           * words a provider row uses.
           *
           * "Add" is the off state of a method with nothing behind it yet,
           * which only bank transfer can be: the row has something to invite,
           * and "Off" would be a state nobody put it in. ON STILL WINS over
           * it, because bank transfer switched on with an empty account is a
           * real state the header counts — the row says so and the form
           * underneath says what is missing, rather than the row quietly
           * reading "Add" while the heading says one method is on.
           */
          const state = method.enabled
            ? strings.settings.methodOn
            : opensAccount && !hasDetails
              ? strings.settings.methodAdd
              : strings.settings.methodOff

          return (
            <li key={method.id}>
              <button
                type="button"
                {...(opensAccount
                  ? { 'aria-expanded': openForm }
                  : { 'aria-pressed': method.enabled })}
                /*
                 * COMPOSED, not left to the DOM — the lesson from the rows
                 * below. The name a browser builds from these spans runs the
                 * words together: "Bank transferNo account details yetAdd".
                 * Written out it reads as three facts: which method, what it
                 * holds, whether it prints.
                 */
                aria-label={
                  subtitle === ''
                    ? `${method.name}. ${state}`
                    : `${method.name}. ${subtitle}. ${state}`
                }
                onClick={() => {
                  if (!opensAccount) {
                    onToggleMethod(method.id, !method.enabled)
                    return
                  }
                  setHadAccount(hasDetails)
                  setOpenForm((open) => !open)
                }}
                className="flex w-full items-center gap-3 p-3 text-start"
              >
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand/10 text-brand-ink">
                  <Icon name={METHOD_ICONS[method.id] ?? 'credit-card'} className="size-[18px]" />
                </span>

                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{method.name}</span>
                  {/*
                    §J: "the bank-transfer row shows the live account details".
                    The row says what a customer will actually be told to pay
                    into, so a stale or empty account is visible here rather
                    than discovered on a sent invoice.
                  */}
                  {subtitle !== '' && (
                    <span className="block truncate text-[11.5px] opacity-70">{subtitle}</span>
                  )}
                </span>

                <span
                  data-method-state={method.id}
                  className={`shrink-0 text-xs font-semibold ${
                    method.enabled ? 'text-status-good' : 'opacity-70'
                  }`}
                >
                  {state}
                </span>
                {opensAccount ? (
                  <Icon
                    name="chevron-right"
                    className={`size-[15px] shrink-0 opacity-70 ${openForm ? 'rotate-90' : ''}`}
                    aria-hidden
                  />
                ) : (
                  /*
                    THE COLUMN IS KEPT EVEN WITH NOTHING IN IT, so the state
                    words line up down the card. A row whose word sat 15px
                    further right than the one above it would read as a
                    mistake rather than as a row with nothing to open.
                  */
                  <span aria-hidden className="w-[15px] shrink-0" />
                )}
              </button>

              {opensAccount && openForm && (
                <AccountDetails
                  country={country}
                  currency={accountCurrency}
                  fields={fields}
                  values={bankValues}
                  problems={problems}
                  showsProblem={showsProblem}
                  onValue={onBankValue}
                  onTouch={(kind) => setTouched((previous) => new Set(previous).add(kind))}
                  onCountry={onAccountCountry}
                  onDone={() => {
                    /*
                     * THE FIRST FILL SWITCHES IT ON, and only the first.
                     *
                     * Somebody who typed in their account and pressed "Save
                     * and close" has said what they want; making them then
                     * find a control is a second answer to a question they
                     * already gave. But an account that was ALREADY there
                     * has the switch above this button, so saying it again
                     * here would overrule somebody who had just switched the
                     * method off — the form undoing the form.
                     */
                    if (!hadAccount && !bankTransferOn && problems.length === 0) {
                      onToggleMethod('bank_transfer', true)
                    }
                    setOpenForm(false)
                  }}
                  {...(hadAccount && problems.length === 0
                    ? {
                        enabled: bankTransferOn,
                        onToggle: (next: boolean) => onToggleMethod('bank_transfer', next),
                      }
                    : {})}
                />
              )}
            </li>
          )
        })}
      </ul>

      {/*
        §J'S OTHER HALF. The bank account is one way to be paid; the links
        are the rest of the list §J has always named, and until now the only
        thing switching one on did was print its name with nothing behind it.
      */}
      {onPaymentLinks !== undefined && (
        <PaymentLinkSection
          country={country}
          links={paymentLinks}
          onChange={onPaymentLinks}
          /*
           * THE COMPANY'S OWN LIST, not the methods rendered above it.
           *
           * This read `methods`, which is the curated set §J calls always
           * available — bank transfer and cash on delivery — and a link
           * provider is never in it. So toggling Paystack on wrote
           * `paystack_page` into `enabledPaymentMethods` and the chip read
           * back Off, because it was asking a list that could not contain
           * the answer. Found on the phone; the jsdom test passed `enabled`
           * straight in, so the seam between these two components was the
           * one thing it could not see.
           */
          enabled={enabledMethodIds}
          onToggle={onToggleMethod}
        />
      )}
    </section>
  )
}
