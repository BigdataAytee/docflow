/**
 * The review screen, as a gate (§N).
 *
 * §N's rule is not "a review screen exists", it is "nothing issues a
 * document, creates a payment, updates a customer or completes a delivery
 * without confirmation". So these assert what the sheet REFUSES to do, not
 * what it draws: the failures that matter here are a value reaching a draft
 * that nobody saw, and a blank being filled in on the way.
 */

import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { CaptureSheet } from './CaptureSheet'
import { CaptureError, type CapturePorts, available, unavailable } from './port'
import { CompanyProvider } from '../../app/context'
import { createMemoryRepositories } from '../../data/repositories'
import { regionProfile } from '../settings/region'

afterEach(cleanup)

const portsThatHear = (text: string, partial = false): CapturePorts => ({
  speech: {
    availability: () => Promise.resolve(available()),
    listen: () => Promise.resolve({ text, partial }),
    stop: () => Promise.resolve(),
  },
  text: {
    availability: () => Promise.resolve(available()),
    read: () => Promise.resolve({ text, partial }),
  },
})

const portsThatRefuse = (why: Parameters<typeof unavailable>[0]): CapturePorts => ({
  speech: {
    availability: () => Promise.resolve(unavailable(why)),
    listen: () => Promise.reject(new CaptureError(why)),
    stop: () => Promise.resolve(),
  },
  text: {
    availability: () => Promise.resolve(unavailable(why)),
    read: () => Promise.reject(new CaptureError(why)),
  },
})

const show = (ports: CapturePorts, onConfirmed = vi.fn(), kind: 'speak' | 'scan' = 'speak') => {
  render(
    <CompanyProvider
      companyId="co_1"
      repositories={createMemoryRepositories()}
      profile={regionProfile('NG')}
    >
      <CaptureSheet
        kind={kind}
        ports={ports}
        currency="NGN"
        onClose={vi.fn()}
        onConfirmed={onConfirmed}
      />
    </CompanyProvider>,
  )
  return onConfirmed
}

const SPOKEN = 'Invoice for Okoro, 20 bags of cement at 5000 each'

describe('Nothing reaches a draft without confirmation (§N)', () => {
  /**
   * THE ONE THIS FILE IS FOR. The words arrive, the lines are extracted, and
   * the caller hears NOTHING until a person has pressed the button.
   */
  it('hands back nothing until the button is pressed', async () => {
    const onConfirmed = show(portsThatHear(SPOKEN))

    await screen.findByText(/Okoro/)
    expect(onConfirmed, 'an extraction reached the caller unreviewed').not.toHaveBeenCalled()
  })

  it('hands back the lines once it is pressed', async () => {
    const user = userEvent.setup()
    const onConfirmed = show(portsThatHear(SPOKEN))

    await user.click(await screen.findByRole('button', { name: /Create the draft/ }))
    expect(onConfirmed).toHaveBeenCalledTimes(1)
    const result = onConfirmed.mock.calls[0]?.[0]
    expect(result.items.length).toBeGreaterThan(0)
  })

  /** §D.5: "delivery note for Okoro" makes a WAYBILL, not an invoice. */
  it('carries the type the words named', async () => {
    const user = userEvent.setup()
    const onConfirmed = show(portsThatHear('Delivery note for Okoro, 20 bags of cement'))

    await user.click(await screen.findByRole('button', { name: /Create the draft/ }))
    expect(onConfirmed.mock.calls[0]?.[0].type).toBe('waybill')
  })
})

describe('The original text is preserved, verbatim (§N)', () => {
  /**
   * The only way to tell a mis-HEARING from a mis-PARSE. "20 bags" read as
   * "20 bugs" and "twenty bags" read as "20 bags" look identical in the list
   * of lines and need completely different fixes.
   */
  it('shows exactly what the phone heard', async () => {
    show(portsThatHear(SPOKEN))
    const original = await screen.findByText(SPOKEN)
    expect(original).toBeInTheDocument()
  })
})

describe('Missing values stay missing (§N)', () => {
  /**
   * A price that was not spoken is BLANK, never zero and never guessed. A
   * zero on a document claims the goods were free, which is a worse lie than
   * an empty box asking for the number.
   */
  it('leaves an unspoken price empty rather than zero', async () => {
    const user = userEvent.setup()
    const onConfirmed = show(portsThatHear('Invoice for Okoro, 20 bags of cement'))

    await user.click(await screen.findByRole('button', { name: /Create the draft/ }))
    const items = onConfirmed.mock.calls[0]?.[0].items
    expect(items[0]?.unitPriceMinor, 'a price nobody said was invented').toBeUndefined()
  })

  /** And no customer is no customer — not a blank string standing in. */
  it('passes no customer when none was heard', async () => {
    const user = userEvent.setup()
    const onConfirmed = show(portsThatHear('20 bags of cement at 5000 each'))

    await user.click(await screen.findByRole('button', { name: /Create the draft/ }))
    expect(onConfirmed.mock.calls[0]?.[0].customerName).toBeUndefined()
  })
})

describe('What a person types wins (§N)', () => {
  it('carries an edited description through', async () => {
    const user = userEvent.setup()
    const onConfirmed = show(portsThatHear(SPOKEN))

    const field = (await screen.findAllByLabelText(/Description|Item/i))[0]
    expect(field).toBeDefined()
    await user.clear(field!)
    await user.type(field!, 'Dangote cement')
    await user.click(screen.getByRole('button', { name: /Create the draft/ }))

    expect(onConfirmed.mock.calls[0]?.[0].items[0]?.description).toBe('Dangote cement')
  })
})

describe('A refusal explains itself and leaves a way on (§N)', () => {
  /**
   * THE ONE §N EXISTS FOR. A phone that can only transcribe by sending the
   * audio away is told so plainly — never "check your connection", which
   * would invite a retry that cannot work and implies the app would use the
   * network if it could.
   */
  it('says plainly when the phone can only do it online', async () => {
    show(portsThatRefuse('not_on_device'))

    const said = await screen.findByRole('alert')
    expect(said.textContent ?? '').toMatch(/sending the recording away/i)
    expect(said.textContent ?? '', 'a refusal was dressed up as a connection problem').not.toMatch(
      /connection|offline|internet/i,
    )
  })

  it.each(['no_permission', 'no_engine', 'engine_failed', 'not_native'] as const)(
    'explains %s rather than failing silently',
    async (why) => {
      show(portsThatRefuse(why))
      const said = await screen.findByRole('alert')
      expect((said.textContent ?? '').length).toBeGreaterThan(10)
    },
  )

  /** §N's "never a dead button": every refusal still offers the way on. */
  it('offers to continue manually', async () => {
    show(portsThatRefuse('no_engine'))
    expect(await screen.findByRole('button', { name: /Continue manually/ })).toBeInTheDocument()
  })
})

describe('A half-heard sentence is worth more than an error (§N)', () => {
  /**
   * "Failure always offers Continue manually WITH WHATEVER WAS RECOVERED."
   * A partial result shows the lines it caught AND says it is partial, so
   * nobody assumes the list is complete.
   */
  it('reviews what was caught and says it was partial', async () => {
    show(portsThatHear(SPOKEN, true))

    await screen.findByText(/Okoro/)
    expect(screen.getByText(/Only part of this came through/)).toBeInTheDocument()
  })
})

describe('Nothing readable is still not an error (§N)', () => {
  it('offers to type it when nothing could be read', async () => {
    show(portsThatHear('...'))
    expect(await screen.findByText(/Nothing could be read/)).toBeInTheDocument()
  })

  /** And the confirm is unavailable, because there is nothing to confirm. */
  it('will not create a draft from nothing', async () => {
    show(portsThatHear('...'))
    const confirm = await screen.findByRole('button', { name: /Create the draft/ })
    expect(confirm).toBeDisabled()
  })
})
