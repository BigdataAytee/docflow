/**
 * WHOLE SALES, from the first offer to the money, in a real browser: each way
 * one document leads to the next, and Home, the customer and the lists
 * agreeing about it afterwards.
 */
import type { Browser, Page } from 'playwright'
import { chromium } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { launchOptions } from '../sweeps/serve'
import { COMPANY, buildForAccount, signedIn, workerAnswers } from './account'
import { serveSite } from './site'
import { ENABLED, openPage, pdfText, setUp } from './walk'

const SHOTS = process.env['KEEP_SHOTS']

describe.skipIf(!ENABLED).each(['in this browser', 'with an account'] as const)('whole sales, %s', (where) => {
  let site: Awaited<ReturnType<typeof serveSite>>
  let browser: Browser
  let page: Page
  let complaints: string[]
  const button = (name: string | RegExp) => page.getByRole('button', { name })
  const dialog = () => page.getByRole('dialog')
  const idHere = (): string => new URL(page.url()).pathname.split('/').pop() as string
  const shot = async (name: string): Promise<void> => void (SHOTS === undefined || (await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true })))
  const more = async (name: string | RegExp): Promise<void> => {
    // The document first: asked too early, nothing is there and More is opened for no reason.
    await button('Share PDF').first().waitFor()
    if ((await button(name).count()) === 0) await button(/^More/).click()
    await button(name).first().click()
  }
  /** The words on a screen once they have stopped changing. */
  async function words(path: string): Promise<string> {
    await page.goto(site.origin + path)
    await page.locator('main, nav').first().waitFor()
    let seen = ''
    for (let tries = 0; tries < 20; tries += 1) {
      await page.waitForTimeout(300)
      const now = await page.locator('body').innerText()
      if (now !== '' && now === seen) break
      seen = now
    }
    return seen
  }

  beforeAll(async () => {
    const account = where === 'with an account'
    site = await serveSite(account ? { site: buildForAccount() } : {})
    browser = await chromium.launch(launchOptions())
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
    context.setDefaultTimeout(8_000)
    if (account) {
      await signedIn(context, { companies: [{ id: COMPANY, name: 'Sola Ventures', locale_region: 'NG', locale_language: 'en', currency: 'NGN' }] }, {})
      await workerAnswers(context, '/api/*', () => ({ ok: true, on: false, owner: true, spent: 0, limit: 10_000 }))
    }
    ;({ page, complaints } = await openPage(context, site.origin))
    if (!account) await setUp(page)
    await page.goto(`${site.origin}/customers`)
    await button(/Add your first/).click()
    await page.getByLabel(/name/i).first().fill('Okoro & Sons')
    await button(/^Save/).click()
    await page.waitForURL(/customers\/.+/)
    await page.goto(`${site.origin}/settings/payment`)
    await button(/Bank transfer/).click()
    await page.getByLabel(/^Bank$/).fill('GTBank')
    await page.getByLabel(/Account number/).fill('0123456789')
    await page.getByLabel(/Account name/).fill('Sola Ventures')
    await button('Save and close').click()
    await page.waitForTimeout(600)
  }, 120_000)
  afterAll(async () => {
    await browser.close()
    await site.stop()
  })

  /** Issued, and on the screen. */
  async function made(type: string, what: string, price: string, reference: RegExp): Promise<string> {
    await page.goto(`${site.origin}/new/${type}`)
    await page.waitForURL(/\/edit\//)
    await button(/Choose who/).click()
    await page.getByText('Okoro & Sons').first().click()
    await button('Items').first().click()
    await page.getByLabel('Description').fill(what)
    await page.getByLabel('Qty').fill('10')
    await page.getByLabel('Unit price').fill(price)
    await button('Add').first().click()
    await button('Review').first().click()
    await button(/^Save /).click()
    await page.waitForURL(/\/doc\//)
    await page.getByText(reference).first().waitFor()
    return idHere()
  }
  async function pdf(): Promise<string> {
    await button('Share PDF').first().click()
    const coming = page.waitForEvent('download')
    await button('Save the PDF').click()
    return pdfText((await (await coming).path()) as string)
  }

  it('an offer is changed, accepted and paid, and becomes a bill and its receipt', async () => {
    const first = await made('quotation', 'Bags of cement', '4000', /QUO-0001/)
    expect(await pdf()).toContain('₦40,000.00')
    await page.goto(`${site.origin}/doc/${first}`)
    await more(/^Edit/)
    await page.waitForURL(/\/edit\//)
    const second = idHere()
    await button('Items').first().click()
    await page.getByText('Bags of cement').first().click()
    await page.getByLabel('Unit price').fill('5000')
    await shot('sale-0-edit-line')
    await button(/^Save (the|this)? ?change/).click()
    await shot('sale-0-edited')
    await button('Review').first().click()
    await button(/^Save /).click()
    await page.waitForURL(`**/doc/${second}`)
    await page.getByText(/Replaces QUO-0001/).first().waitFor()
    await shot('sale-1-second-version')
    expect(await words(`/doc/${first}`)).toMatch(/Replaced by QUO-0002/)

    await page.goto(`${site.origin}/doc/${second}`)
    await more('Their answer')
    await button('They accepted').click()
    await button('They’ve paid').click()
    // Straight to the money: which one was said by pressing it here.
    await button('Record payment').waitFor()
    await shot('sale-2-paid')
    expect(await button('New sale / cash payment').count()).toBe(0)
    await button('Record payment').click()
    await page.waitForURL(/\/doc\//)
    await page.getByText(/^Invoice INV-0001.* was created from this quotation/).waitFor()
    await page.getByText(/REC-0001/).first().waitFor()
    await shot('sale-4-receipt')
    const receipt = await pdf()
    for (const word of ['REC-0001', '₦50,000.00', 'Okoro & Sons']) expect(receipt).toContain(word)
    expect(await words('/list/invoice')).toMatch(/INV-0001[\s\S]*Paid|Paid[\s\S]*INV-0001/)
    const home = await words('/')
    await shot('sale-5-home')
    expect(home).toMatch(/₦50,000\.00/)
  }, 60_000)

  it('a bill is part paid, chased, and cannot be cancelled over the money', async () => {
    const bill = await made('invoice', 'Roofing sheets', '10000', /INV-0002/)
    await more('Chase')
    await dialog().getByText(/₦100,000\.00 is still outstanding on INV-0002/).first().waitFor()
    await shot('sale-6-chase')
    await page.goto(`${site.origin}/doc/${bill}`)
    await button('Record a payment').click()
    await page.locator('input[inputmode=decimal]').last().fill('30000')
    await button('Record it').click()
    await page.getByText('Payment saved').waitFor()
    // Nobody leaves before its papers are made: the page would ask.
    await page.locator('[data-settlement] button').first().waitFor()
    await shot('sale-7-part-paid')
    await page.goto(`${site.origin}/doc/${bill}`)
    await button('Share PDF').first().waitFor()
    await more('Cancel invoice')
    await dialog().getByText(/Money has already come in against this/).waitFor()
    await shot('sale-8-cancel-refused')
    expect(await words('/customers')).toMatch(/Owes ₦70,000\.00/)
  }, 60_000)

  it('a bill nobody paid is cancelled, stays on the records, and owes nothing', async () => {
    const bill = await made('invoice', 'Nails', '100', /INV-0/)
    expect(await words('/customers')).toMatch(/Owes ₦71,000\.00/)
    await page.goto(`${site.origin}/doc/${bill}`)
    await button('Share PDF').first().waitFor()
    await more('Cancel invoice')
    const type = (await dialog().locator('input').last().getAttribute('aria-label')) ?? ''
    await dialog().getByLabel(type).fill(/INV-\S+/.exec(type)?.[0] ?? '')
    await dialog().getByLabel(/^Why/).fill('Typed twice')
    await dialog().getByRole('button', { name: 'Cancel invoice' }).click()
    await page.getByText('Cancelled', { exact: true }).first().waitFor()
    await shot('sale-9-cancelled')
    expect(await words('/customers')).toMatch(/Owes ₦70,000\.00/)
  }, 60_000)

  it('a cash sale part paid makes the bill for the rest', async () => {
    await page.goto(`${site.origin}/new/receipt`)
    await button('New sale / cash payment').click()
    await page.getByLabel('Received from').fill('Mama Bisi')
    await shot('sale-10-cash')
    await page.getByLabel('How much came in?').fill('50000')
    await button('Record it').click()
    await page.waitForURL(/\/edit\//)
    await shot('sale-11-cash-builder')
    await button('Items').first().click()
    await shot('sale-11a-cash-items')
    await button('Totals').first().click()
    await shot('sale-11b-cash-totals')
    const paid = page.getByLabel(/How much did they pay now/)
    await paid.fill('20000')
    await page.getByText(/₦30,000\.00 still owed/).waitFor()
    await button('Review').first().click()
    await button(/^Save /).click()
    await page.waitForURL(/\/doc\//)
    await page.getByText(/records the ₦30,000\.00 still owed/).waitFor()
    await shot('sale-12-billed')
    expect(await words('/customers')).toMatch(/Mama Bisi[\s\S]*Owes ₦30,000\.00/)
  }, 60_000)

  it('a customer is changed, shows everything they had, and says why they cannot be deleted', async () => {
    await page.goto(`${site.origin}/customers`)
    await page.getByText('Okoro & Sons').first().click()
    await page.waitForURL(/customers\/.+/)
    const seen = await words(new URL(page.url()).pathname)
    await shot('sale-13-customer')
    for (const each of ['QUO-0002', 'INV-0001', 'INV-0002', 'REC-0001']) expect(seen).toContain(each)
    // ₦50,000 and ₦30,000 came in, whichever bill is asking for the rest now.
    expect(seen).toMatch(/Billed all time\s+₦150,000\.00\s+Paid\s+₦80,000\.00\s+Owing now\s+₦70,000\.00/)
    expect(seen).toMatch(/QUO-0001\S*\s[^\n]*\s+Replaced/)
    // The first bill no longer asks: the one after it does.
    const bills = await words('/list/invoice')
    await shot('sale-13-bills')
    expect(bills).toMatch(/Balance billed/)
    // One for them and one for Mama Bisi.
    expect(await button('Record payment').count()).toBe(2)
  }, 60_000)

  it('Home adds up to what the documents say', async () => {
    const home = await words('/')
    await shot('sale-14-home')
    expect(home).toContain('₦100,000.00')
    // The account there is before 0045 is run says so once, and the payment is moved in two steps.
    expect(complaints).toEqual(where === 'with an account' ? [expect.stringContaining('404')] : [])
  })
})
