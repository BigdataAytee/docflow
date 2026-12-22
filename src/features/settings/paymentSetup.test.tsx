/**
 * Adding a payment method, and the country that decides its fields (§J, §K).
 *
 * Two things were wrong with "How you get paid", and both were about asking
 * the wrong question at the wrong time.
 *
 *  · THE FORM CAME BEFORE THE DECISION. The screen opened with three empty
 *    bank fields at the top, above the list of methods where the actual
 *    choice is — so somebody who only takes cash on delivery still had to
 *    scroll past somebody else's bank account. The fields belong to bank
 *    transfer; they come out when it does.
 *  · THE QUESTION WAS THE CURRENCY. §J keys its table to the currency, which
 *    is the right key for a lookup and the wrong question for a person:
 *    nobody knows their account as "an NGN account", they know it is a
 *    Nigerian one. The screen asks where the bank is and resolves the
 *    currency from it — §J's definition unchanged, still the only source of
 *    field sets, so nothing here invents a banking rule.
 */

import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { CompanyProvider } from '../../app/context'
import { createMemoryRepositories, emptyState } from '../../data/repositories'
import { PaymentSettings, currencyForCountry } from './PaymentSettings'

const wrap = (node: React.ReactNode) =>
  render(
    <CompanyProvider
      companyId="co_1"
      repositories={createMemoryRepositories(emptyState())}
      profile={{ locale: 'EN-NG' }}
      language="en"
    >
      {node}
    </CompanyProvider>,
  )

const methods = (bankOn: boolean) => [
  { id: 'bank_transfer', name: 'Bank transfer', enabled: bankOn },
  { id: 'cash_on_delivery', name: 'Cash on delivery', enabled: false },
]

/**
 * THE ROW, which is the whole row now (§J).
 *
 * It used to be a 50x44 pill inside a row that was not a button, labelled
 * "Add bank transfer". It is a full-width row button labelled the way the
 * nine provider rows below it are: "Bank transfer. <what it holds>. <state>".
 */
const bankRow = () => screen.getByRole('button', { name: /^Bank transfer\./ })

/**
 * THE SCREEN AS THE APP WIRES IT: typing writes through and comes back as a
 * prop, which is what `onBankValue` does on the real settings screen.
 *
 * Mounting a second copy with the fields pre-filled would not do. The screen
 * reads whether there was an account AS THE FORM OPENS, so a fresh mount
 * holding a finished account is the other journey entirely — the one where
 * the switch, not the button, is in charge.
 */
const liveScreen = (over: Partial<React.ComponentProps<typeof PaymentSettings>> = {}) => {
  const onToggleMethod = vi.fn()
  function Live() {
    const [values, setValues] = useState<Readonly<Record<string, string>>>({})
    return (
      <PaymentSettings
        currency="NGN"
        region="NG"
        bankValues={values}
        methods={methods(false)}
        onBankValue={(kind, value) => setValues((held) => ({ ...held, [kind]: value }))}
        onAccountCountry={vi.fn()}
        onToggleMethod={onToggleMethod}
        {...over}
      />
    )
  }
  wrap(<Live />)
  return onToggleMethod
}

const screenWith = (over: Partial<React.ComponentProps<typeof PaymentSettings>> = {}) =>
  wrap(
    <PaymentSettings
      currency="NGN"
      region="NG"
      bankValues={{}}
      methods={methods(false)}
      onBankValue={vi.fn()}
      onAccountCountry={vi.fn()}
      onToggleMethod={vi.fn()}
      {...over}
    />,
  )

describe('The account form comes out when the method does (§J, Rule #1)', () => {
  /**
   * THE ONE THIS IS FOR. An owner arriving to switch on cash on delivery was
   * met by an empty bank form they had not asked for and did not want.
   */
  it('shows no bank fields until somebody asks for them', () => {
    screenWith()

    expect(screen.queryByLabelText('Bank')).toBeNull()
    expect(screen.queryByLabelText('Account number')).toBeNull()
    // The methods are the screen, and they are all there.
    expect(screen.getByText('Bank transfer')).toBeInTheDocument()
    expect(screen.getByText('Cash on delivery')).toBeInTheDocument()
  })

  it('opens them on Add, and shuts them again', async () => {
    const user = userEvent.setup()
    screenWith()

    await user.click(bankRow())
    expect(screen.getByLabelText('Bank')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Save and close' }))
    expect(screen.queryByLabelText('Bank')).toBeNull()
  })

  /**
   * ALREADY OPEN WHEN THERE IS SOMETHING WRONG. A method switched on with no
   * account behind it is a promise with nothing behind it, and leaving
   * somebody to discover which row to tap is the wrong way to say so.
   */
  it('opens itself when the method is on with no account behind it', () => {
    screenWith({ methods: methods(true) })

    expect(screen.getByLabelText('Bank')).toBeInTheDocument()
    expect(screen.getByText('Bank is needed.')).toBeInTheDocument()
  })

  /** And stays shut when the account is already there. */
  it('stays shut when there is an account to show', () => {
    screenWith({
      methods: methods(true),
      bankValues: {
        bank_name: 'Guaranty Trust Bank',
        account_number: '0123456789',
        account_name: 'Sola Ventures',
      },
    })

    expect(screen.queryByLabelText('Bank')).toBeNull()
    // §J: "the bank-transfer row shows the live account details."
    expect(screen.getByText(/Guaranty Trust Bank · 0123456789/)).toBeInTheDocument()
  })

  /**
   * FINISHING THE FORM SWITCHES IT ON — the first time, and only then.
   *
   * Somebody who typed in their account and pressed "Save and close" has
   * said what they want; sending them back to find a control is asking a
   * question they already answered. Typed in here rather than handed over in
   * the fixture, because an account that was ALREADY there is the other half
   * of this rule and is tested below: the two must never both apply.
   */
  it('switches the method on when the first account is finished', async () => {
    const user = userEvent.setup()
    const onToggleMethod = liveScreen()

    await user.click(bankRow())
    await user.type(screen.getByLabelText('Bank'), 'Guaranty Trust Bank')
    await user.type(screen.getByLabelText('Account number'), '0123456789')
    await user.type(screen.getByLabelText('Account name'), 'Sola Ventures')
    await user.click(screen.getByRole('button', { name: 'Save and close' }))

    expect(onToggleMethod).toHaveBeenCalledWith('bank_transfer', true)
  })

  /**
   * AND NOTHING ARGUES WITH IT WHILE IT IS BEING FILLED IN.
   *
   * A switch reading "Off" above a button that is about to switch the method
   * on is the screen contradicting itself in the space of 60px. So the first
   * fill has no switch: the button is the answer.
   */
  it('offers no switch while the first account is being filled in', async () => {
    const user = userEvent.setup()
    const onToggleMethod = liveScreen()

    await user.click(bankRow())
    expect(screen.getByLabelText('Bank')).toBeInTheDocument()
    expect(screen.queryByRole('switch')).toBeNull()

    /*
     * AND NOT WHEN THE LAST FIELD LANDS EITHER, which is where a switch
     * conditioned only on the account being valid would appear: under
     * somebody's fingers, reading "Off", directly above the button that is
     * about to switch the method on.
     */
    await user.type(screen.getByLabelText('Bank'), 'Guaranty Trust Bank')
    await user.type(screen.getByLabelText('Account number'), '0123456789')
    await user.type(screen.getByLabelText('Account name'), 'Sola Ventures')

    expect(
      screen.queryByRole('switch'),
      'a switch appeared mid-fill, above a button that disagrees with it',
    ).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Save and close' }))
    expect(onToggleMethod).toHaveBeenCalledWith('bank_transfer', true)
  })

  /**
   * AN ACCOUNT THAT WAS ALREADY THERE IS THE SWITCH'S, not the button's.
   *
   * THE ONE THIS IS FOR. With an account saved, the row used to carry a
   * pencil AND a chip — two tap targets in one row, which is the mis-tap
   * `PaymentLinkSection` wrote "ONE ROW, ONE TAP TARGET" about. The chip
   * moved into the form, where the thing it switches is visible; and
   * "Save and close" must not then overrule it, or the form would undo the
   * form.
   */
  it('leaves an account that was already there to the switch', async () => {
    const user = userEvent.setup()
    const onToggleMethod = vi.fn()
    screenWith({
      bankValues: {
        bank_name: 'Guaranty Trust Bank',
        account_number: '0123456789',
        account_name: 'Sola Ventures',
      },
      onToggleMethod,
    })

    await user.click(bankRow())
    const toggle = screen.getByRole('switch')
    expect(toggle).toHaveAttribute('aria-checked', 'false')

    await user.click(screen.getByRole('button', { name: 'Save and close' }))
    expect(
      onToggleMethod,
      'saving an account that was already there switched the method on behind the switch',
    ).not.toHaveBeenCalled()

    await user.click(bankRow())
    await user.click(screen.getByRole('switch'))
    expect(onToggleMethod).toHaveBeenCalledWith('bank_transfer', true)
  })

  /** But never on an account that is not filled in — that is the promise. */
  it('does not switch it on behind an incomplete account', async () => {
    const user = userEvent.setup()
    // Empty when the form opens, so this is a FIRST fill and the only thing
    // standing between it and being switched on is the missing fields.
    const onToggleMethod = liveScreen()

    await user.click(bankRow())
    await user.type(screen.getByLabelText('Bank'), 'Guaranty Trust Bank')
    await user.click(screen.getByRole('button', { name: 'Save and close' }))

    expect(onToggleMethod).not.toHaveBeenCalled()
  })
})

/**
 * ONE ROW, ONE TAP TARGET (§J, §G).
 *
 * THE ONE THIS IS FOR, found by looking at the screen rather than by any
 * test: the two method rows were the odd ones out on their own screen. They
 * were not buttons at all — a 50x44 pill sat at the end of an inert row,
 * directly above nine provider rows that are full-width buttons with a
 * chevron. And bank transfer, once switched on, carried TWO pills side by
 * side: a pencil that opened the account and a chip that switched the method
 * off. Two competing targets in one row is how somebody switches a method
 * off while reaching for its details — which is the exact words
 * `PaymentLinkSection` wrote above its own rows, and these two never got.
 *
 * So: count the controls in the row, in every state the row has.
 */
describe('One row, one tap target (§J, §G)', () => {
  const rows = () => [...document.querySelectorAll('ul.glass-solid > li')]
  const controlsIn = (row: Element) => [...row.querySelectorAll('button')]

  const ACCOUNT = {
    bank_name: 'Guaranty Trust Bank',
    account_number: '0123456789',
    account_name: 'Sola Ventures',
  }

  it.each([
    ['nothing set up', { bankValues: {}, methods: methods(false) }],
    ['an account saved and the method off', { bankValues: ACCOUNT, methods: methods(false) }],
    ['an account saved and the method on', { bankValues: ACCOUNT, methods: methods(true) }],
  ])('gives each method exactly one control, with %s', (_state, props) => {
    screenWith(props)

    for (const row of rows()) {
      const controls = controlsIn(row)
      expect(
        controls.length,
        `${row.textContent ?? ''} carries ${controls.length} tap targets: ${controls
          .map((control) => control.getAttribute('aria-label') ?? control.textContent)
          .join(' | ')}`,
      ).toBe(1)
      // And it is the ROW, not something sitting at the end of one.
      expect(controls[0]).toBe(row.firstElementChild)
      expect(controls[0]?.className).toContain('w-full')
    }
  })

  /** Each one says the three facts a provider row says, in the same order. */
  it('names the method, what it holds and whether it prints', () => {
    screenWith({ bankValues: ACCOUNT, methods: methods(true) })

    expect(bankRow().getAttribute('aria-label')).toBe(
      'Bank transfer. Guaranty Trust Bank · 0123456789 · Sola Ventures. On',
    )
    expect(
      screen.getByRole('button', { name: /^Cash on delivery\./ }).getAttribute('aria-label'),
    ).toBe('Cash on delivery. Pay the driver. Off')
  })

  /**
   * AND "ADD" IS KEPT FOR THE ROW THAT HAS SOMETHING TO ADD. A method with
   * nothing behind it yet is not "Off" — nobody switched it off — and the
   * word is the one invitation on a card where every other row is a state.
   */
  it('says Add on a bank transfer with no account yet', () => {
    screenWith()

    expect(bankRow().getAttribute('aria-label')).toBe(
      'Bank transfer. No account details yet. Add',
    )
  })

  /**
   * AND A METHOD THIS SCREEN DOES NOT KNOW GETS NO LINE, rather than
   * somebody else's. The line is read out as part of the row now, so a card
   * method arriving in Phase 5 inheriting "Pay the driver" would be a
   * sentence spoken aloud that is not true of it.
   */
  it('gives a method it does not know no line of its own', () => {
    screenWith({
      methods: [...methods(false), { id: 'paystack', name: 'Paystack', enabled: false }],
    })

    const row = screen.getByRole('button', { name: /^Paystack\./ })
    expect(row.getAttribute('aria-label')).toBe('Paystack. Off')
    expect(row).not.toHaveTextContent('Pay the driver')
  })

  /**
   * A CHEVRON MEANS THERE IS SOMETHING BEHIND THIS. Bank transfer has an
   * account, so its row opens it — and does not switch anything on the way.
   */
  it('opens the account from the bank transfer row, and switches nothing', async () => {
    const user = userEvent.setup()
    const onToggleMethod = vi.fn()
    screenWith({ bankValues: ACCOUNT, methods: methods(true), onToggleMethod })

    await user.click(bankRow())

    expect(screen.getByLabelText('Bank')).toBeInTheDocument()
    expect(onToggleMethod).not.toHaveBeenCalled()
  })

  /**
   * AND NO CHEVRON MEANS THE ROW IS THE ANSWER. Cash on delivery holds
   * nothing — there is nothing to open and nothing to fill in — so the row
   * is the switch, and it stays one tap (Rule #1).
   */
  it('switches cash on delivery from its own row', async () => {
    const user = userEvent.setup()
    const onToggleMethod = vi.fn()
    screenWith({ onToggleMethod })

    const row = screen.getByRole('button', { name: /^Cash on delivery\./ })
    expect(row).toHaveAttribute('aria-pressed', 'false')
    await user.click(row)

    expect(onToggleMethod).toHaveBeenCalledWith('cash_on_delivery', true)
  })
})

describe('The country is the question, and the fields follow it (§J)', () => {
  /** The lookup, which is all this is: §J still owns every field set. */
  it('resolves a country to its currency, and an unknown one to the fallback', () => {
    expect(currencyForCountry('NG', 'USD')).toBe('NGN')
    expect(currencyForCountry('gb', 'USD')).toBe('GBP')
    expect(currencyForCountry('ZZ', 'USD')).toBe('USD')
  })

  /**
   * THE COUNTRY IS ASKED FIRST, and pre-answered from the business's own
   * region — the app already knows it, and Rule #1 forbids asking twice.
   */
  it('asks where the account is, already set to the business’s country', async () => {
    const user = userEvent.setup()
    screenWith()
    await user.click(bankRow())

    expect(screen.getByLabelText('Which country is the account in?')).toHaveValue('NG')
  })

  /**
   * THE ONE THIS IS FOR. Pick the United Kingdom and the form becomes §J's
   * GBP set — Bank · Sort code · Account number · Account name — because that
   * is what a customer paying into a British account needs.
   */
  it('renders the fields the chosen country’s banks use', async () => {
    const user = userEvent.setup()
    screenWith({ accountCountry: 'GB' })

    await user.click(bankRow())
    expect(screen.getByLabelText('Sort code')).toBeInTheDocument()
    expect(screen.queryByLabelText('Routing number')).toBeNull()
  })

  /**
   * §J: "switching currency re-renders the fields and says so."
   *
   * AND IT READS AS ENGLISH FOR EVERY COUNTRY. The line said "banks in
   * United Kingdom use" on the phone: the definite article belongs to a
   * handful of names and to nothing else, and an article table for 240
   * countries would be inventing linguistic data in every language §D has to
   * carry. The name leads and "there" points back at it, which is correct
   * for all of them — so this asserts the awkward one, not the easy one.
   */
  it('names the country without tripping over its article', async () => {
    const user = userEvent.setup()
    screenWith({ accountCountry: 'GB' })

    await user.click(bankRow())
    expect(screen.getByText(/United Kingdom — the details banks there ask for/)).toBeInTheDocument()
    expect(
      screen.queryByText(/in United Kingdom/),
      'the line needs an article it cannot know',
    ).toBeNull()
  })

  /** Choosing one is a change to the company, not to this screen's state. */
  it('reports a chosen country to be stored', async () => {
    const user = userEvent.setup()
    const onAccountCountry = vi.fn()
    screenWith({ onAccountCountry })

    await user.click(bankRow())
    await user.selectOptions(
      screen.getByLabelText('Which country is the account in?'),
      'GH',
    )

    expect(onAccountCountry).toHaveBeenCalledWith('GH')
  })

  /**
   * AND THE BUSINESS'S OWN CURRENCY IS NOT TOUCHED. What a business PRICES in
   * and where its money LANDS are two facts: a Nigerian business billing in
   * sterling has both, and this screen only ever answers the second.
   */
  it('leaves an unlisted country on the business’s currency', async () => {
    const user = userEvent.setup()
    // Antarctica has no currency in the table; the business's own stands.
    screenWith({ accountCountry: 'AQ', currency: 'GBP' })

    await user.click(bankRow())
    expect(screen.getByLabelText('Sort code')).toBeInTheDocument()
  })
})

/**
 * The seam between the two halves of this screen (§J).
 *
 * FOUND ON THE PHONE, and invisible to every test above it. `PaymentSettings`
 * told `PaymentLinkSection` which providers were on by filtering `methods` —
 * the curated set §J calls always available, bank transfer and cash on
 * delivery — and a link provider is never in that list. So switching Paystack
 * on wrote `paystack_page` into `enabledPaymentMethods` and the chip read
 * back "Off", because it was asking a list that could not contain the answer.
 *
 * The link tests passed `enabled` straight into the section, which is exactly
 * why they could not see it: the bug was in who computes that prop, and they
 * supplied it themselves. Asserted here, one level up, where the two halves
 * actually meet.
 */
describe('A switched-on link reads back as on (§J)', () => {
  const LINK = { provider: 'paystack_page' as const, value: 'paystack.com/pay/dynamic' }

  it('shows On for a link the company has enabled', () => {
    screenWith({
      paymentLinks: [LINK],
      enabledMethodIds: ['paystack_page'],
      onPaymentLinks: vi.fn(),
    })

    expect(
      screen.getByRole('button', { name: /^Paystack\./ }).getAttribute('aria-label'),
      'the row asked a list that cannot contain a link provider',
    ).toContain('On')
  })

  it('shows Off for one it has not', () => {
    screenWith({ paymentLinks: [LINK], enabledMethodIds: [], onPaymentLinks: vi.fn() })
    expect(
      screen.getByRole('button', { name: /^Paystack\./ }).getAttribute('aria-label'),
    ).toContain('Off')
  })

  /** And the methods above it are unaffected by any of this. */
  it('still reads the methods’ own state', () => {
    screenWith({
      methods: methods(true),
      paymentLinks: [LINK],
      enabledMethodIds: ['bank_transfer'],
      onPaymentLinks: vi.fn(),
    })

    expect(bankRow()).toHaveTextContent('On')
    expect(
      screen.getByRole('button', { name: /^Paystack\./ }).getAttribute('aria-label'),
    ).toContain('Off')
  })
})

/** And the header counts them too, which was the same bug a third time. */
describe('The header counts everything switched on (§J)', () => {
  it('counts a link alongside a method', () => {
    screenWith({
      methods: methods(true),
      paymentLinks: [{ provider: 'paystack_page', value: 'paystack.com/pay/dynamic' }],
      enabledMethodIds: ['bank_transfer', 'paystack_page'],
      onPaymentLinks: vi.fn(),
    })

    expect(
      screen.getByText(/switched on/),
      'the header counted a list that cannot contain a link',
    ).toHaveTextContent('2 switched on')
  })

  it('says none when none is on, whatever is saved', () => {
    screenWith({
      paymentLinks: [{ provider: 'paystack_page', value: 'paystack.com/pay/dynamic' }],
      enabledMethodIds: [],
      onPaymentLinks: vi.fn(),
    })
    expect(screen.getByText('None switched on yet')).toBeInTheDocument()
  })
})

/**
 * The second field has to be reachable (§J, §K).
 *
 * FOUND ON THE PHONE. `onBlur` called a save that also CLOSED the form — so
 * on a mobile-money row, tapping "Name on the account" blurred the number,
 * which saved, which shut the form before the tap landed. The wallet stored
 * its number and never its name, and there was no way to reach the field
 * from the interface at all.
 *
 * Every jsdom test missed it because they all filled one field and pressed
 * the button. Nobody moved between two.
 */
describe('Leaving a field keeps it, and does not close the form (§K)', () => {
  const wallet = () => {
    const onPaymentLinks = vi.fn()
    screenWith({ region: 'NG', enabledMethodIds: [], paymentLinks: [], onPaymentLinks })
    return onPaymentLinks
  }

  it('lets somebody move from the number to the name', async () => {
    const user = userEvent.setup()
    const onPaymentLinks = wallet()

    await user.click(screen.getByRole('button', { name: /^Airtel Money\./ }))
    await user.type(screen.getByLabelText('Airtel Money number'), '0803 456 7890')

    // The tap that used to shut the form.
    await user.click(screen.getByLabelText('Name on the account'))
    expect(
      screen.getByLabelText('Name on the account'),
      'the form closed before the second field could be reached',
    ).toBeInTheDocument()

    await user.type(screen.getByLabelText('Name on the account'), 'Sola Ventures')
    await user.click(screen.getByRole('button', { name: 'Save and close' }))

    expect(onPaymentLinks).toHaveBeenLastCalledWith([
      { provider: 'airtel_money', value: '0803 456 7890', accountName: 'Sola Ventures' },
    ])
  })

  /** And the form only shuts when somebody says so. */
  it('stays open when a field is left', async () => {
    const user = userEvent.setup()
    wallet()

    await user.click(screen.getByRole('button', { name: /^Airtel Money\./ }))
    await user.type(screen.getByLabelText('Airtel Money number'), '0803 456 7890')
    await user.tab()

    expect(screen.getByRole('button', { name: 'Save and close' })).toBeInTheDocument()
  })

  /** A link row has one field, and still closes on the button alone. */
  it('closes a link row only on the button', async () => {
    const user = userEvent.setup()
    wallet()

    await user.click(screen.getByRole('button', { name: /^Paystack\./ }))
    await user.type(screen.getByLabelText('Paystack link'), 'paystack.com/pay/x')
    await user.tab()
    expect(screen.getByLabelText('Paystack link')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Save and close' }))
    expect(screen.queryByLabelText('Paystack link')).toBeNull()
  })
})
