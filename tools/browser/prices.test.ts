// @vitest-environment node
/** Find prices, on the finished site and a phone's screen: looked up, brought back, marked up, quoted (owner, 29 Dec 2026). */
import { join } from 'node:path'

import { PDFDocument, StandardFonts } from 'pdf-lib'
import { type Browser, type Page, chromium } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { launchOptions } from '../sweeps/serve'
import { serveSite } from './site'
import { ENABLED, openPage, setUp } from './walk'

const RATES = 'https://open.er-api.com/**'

describe.skipIf(!ENABLED)('find prices', () => {
  let site: Awaited<ReturnType<typeof serveSite>>
  let browser: Browser
  let page: Page
  let complaints: string[]
  let answering = true
  beforeAll(async () => {
    site = await serveSite()
    browser = await chromium.launch(launchOptions())
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block' })
    context.setDefaultTimeout(12_000)
    await context.route(RATES, (route) =>
      answering
        ? route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { result: 'success', time_last_update_unix: 1_798_502_551, rates: { USD: 1, NGN: 1396.687, GBP: 0.75 } } })
        : route.fulfill({ status: 429, headers: { 'access-control-allow-origin': '*' }, body: '' }),
    )
    await context.route(/alibaba\.com/, (route) => route.fulfill({ body: 'a shop' }))
    ;({ page, complaints } = await openPage(context, site.origin))
    await setUp(page)
    await page.goto(`${site.origin}/requests`)
    await page.getByRole('button', { name: '+ New request' }).click()
    const file = await PDFDocument.create()
    const [paper, font] = [file.addPage([595, 842]), await file.embedFont(StandardFonts.Helvetica)]
    const rows = ['Request for quotation', 'RFQ No: 0080743', '1. CHARGER,BATTERY; TYPE LI-ION, 48V 350A, P/N 0312456 Systems Sunlight 2 pcs', '2. 32A66-10101 Hydraulic hose 12 pcs']
    rows.forEach((words, at) => paper.drawText(words, { x: 40, y: 780 - at * 24, size: 11, font }))
    await page.getByLabel('Add a PDF or file').setInputFiles({ name: 'rfq.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await file.save()) })
    await page.waitForURL(/requests\/./)
  }, 90_000)
  afterAll(async () => {
    await browser.close()
    await site.stop()
  })
  const shot = async (name: string): Promise<void> => {
    if (process.env.KEEP_SHOTS !== undefined) await page.screenshot({ path: join(process.env.KEEP_SHOTS, `${name}.png`) })
  }
  const sheet = () => page.getByRole('dialog', { name: /^Prices for/ })

  it('opens the shops with the part typed in, and takes the price brought back', async () => {
    await page.getByRole('button', { name: 'Yes, that is it' }).click()
    await page.getByRole('button', { name: /^Prices for/ }).first().click()
    await sheet().getByText('Item 1 of 2').waitFor()
    expect(await sheet().getByLabel('What to search for').inputValue()).toContain('0312456')
    await shot('prices-open')
    const shop = sheet().getByRole('link', { name: 'Alibaba' })
    expect(await shop.getAttribute('href')).toMatch(/^https:\/\/www\.alibaba\.com\/.*0312456/)
    expect(await shop.getAttribute('rel')).toContain('noopener')
    const opened = page.context().waitForEvent('page')
    await shop.click()
    await (await opened).close()
    expect(await sheet().getByLabel('Currency').inputValue()).toBe('USD')
    await expect.poll(() => sheet().getByLabel('NGN for 1 USD').inputValue()).toBe('1396.69')
    expect(await sheet().getByLabel('Supplier, if you like').count()).toBe(0)
    await sheet().getByLabel('Price for one').fill('1,000')
    expect(await sheet().getByLabel('Supplier, if you like').inputValue()).toBe('Alibaba')
    await sheet().getByRole('button', { name: 'Add this price' }).click()
    await sheet().getByText('₦1,396,690.00').first().waitFor()
    // A dearer one after it, and a wrong one that is refused.
    await sheet().getByLabel('Currency').selectOption('NGN')
    await sheet().getByRole('button', { name: 'Add this price' }).click()
    await sheet().getByText('Type the price as a number.').waitFor()
    await sheet().getByLabel('Price for one').fill('1500000')
    await sheet().getByLabel('Supplier, if you like').fill('Jiji seller')
    await sheet().getByRole('button', { name: 'Add this price' }).click()
    await sheet().getByText('Jiji seller').waitFor()
    const rows = await sheet().getByRole('listitem').allInnerTexts()
    expect(rows).toHaveLength(2)
    expect(rows[0]).toContain('Alibaba')
    await sheet().getByRole('listitem').first().scrollIntoViewIfNeeded()
    await shot('prices-found')
  }, 60_000)

  it('puts the markup on the one chosen, and quotes at it', async () => {
    await sheet().getByRole('button', { name: 'Use this' }).first().click()
    await sheet().getByLabel('Your markup, %').fill('lots')
    await sheet().getByText('Type the markup as a number').waitFor()
    await sheet().getByLabel('Your markup, %').fill('20')
    await shot('prices-markup')
    await sheet().getByRole('button', { name: 'Quote at ₦1,676,028.00' }).click()
    await sheet().getByText(/^Your price is ₦1,676,028.00/).waitFor()
    await sheet().getByRole('button', { name: 'Next item' }).click()
    await sheet().getByText('Item 2 of 2').waitFor()
    expect(await sheet().getByLabel('What to search for').inputValue()).toContain('32A66-10101')
    await sheet().getByRole('button', { name: 'Close' }).click()
    await page.getByText('Your price: ₦1,676,028.00').waitFor()
    await shot('prices-request')
    // Kept, not only shown.
    await page.reload()
    await page.getByText('Your price: ₦1,676,028.00').waitFor()
    await page.getByRole('button', { name: 'Create quotation' }).click()
    await page.waitForURL(/\/edit\//)
    await page.getByRole('button', { name: /Items/ }).first().click()
    await page.getByText('2 pcs × ₦1,676,028.00').waitFor()
    await shot('prices-quotation')
  }, 60_000)

  it('puts a price chosen afterwards on the draft, and asks for the rate where nobody gives one', async () => {
    answering = false
    await page.goto(`${site.origin}/requests`)
    await page.getByRole('button', { name: /^RFQ 0080743/ }).first().click()
    await page.getByRole('button', { name: /^Prices for/ }).nth(1).click()
    await sheet().getByLabel('Currency').selectOption('GBP')
    await sheet().getByText('Type the rate you use.').waitFor()
    await sheet().getByLabel('Price for one').fill('10')
    await sheet().getByRole('button', { name: 'Add this price' }).click()
    await sheet().getByText('Type the rate as a number.').waitFor()
    await sheet().getByLabel('NGN for 1 GBP').fill('2,000')
    await sheet().getByRole('button', { name: 'Add this price' }).click()
    await sheet().getByRole('button', { name: 'Use this' }).click()
    // The markup of the last one is there to start from.
    expect(await sheet().getByLabel('Your markup, %').inputValue()).toBe('20')
    await sheet().getByRole('button', { name: 'Quote at ₦24,000.00' }).click()
    await sheet().getByText(/^Your price is ₦24,000.00/).waitFor()
    await sheet().getByRole('button', { name: 'Close' }).click()
    await page.getByRole('button', { name: /^Answered by a draft/ }).click()
    // 2 × 1,676,028 and 12 × 24,000.
    await page.getByText(/3,640,056/).first().waitFor()
    await shot('prices-draft')
    expect(complaints.filter((each) => !/429|er-api/.test(each))).toEqual([])
  }, 60_000)
})
