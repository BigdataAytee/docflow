/**
 * A PICTURE, READ BY THE REAL ENGINE, IN A REAL BROWSER (§N).
 *
 * Every other test of scanning stands in for the engine. This one draws an
 * order, hands the file over the way a camera does, and follows the words into
 * a document and into a request, under the policy the host really sends.
 */
import { type Browser, type Page, chromium } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { launchOptions } from '../sweeps/serve'
import { serveSite } from './site'
import { ENABLED, openPage, setUp } from './walk'

/** What a camera or a screenshot would hand over, as a PNG. */
async function pictureOf(browser: Browser, lines: readonly string[]): Promise<Buffer> {
  const page = await browser.newPage({ viewport: { width: 720, height: 900 } })
  await page.setContent(
    `<body style="margin:40px;font:26px/2 Arial;white-space:pre">${lines.join('\n')}</body>`,
  )
  const picture = await page.screenshot()
  await page.close()
  return picture
}

describe.skipIf(!ENABLED)('reading a picture in the browser', () => {
  let site: Awaited<ReturnType<typeof serveSite>>
  let browser: Browser
  beforeAll(async () => {
    site = await serveSite()
    browser = await chromium.launch(launchOptions())
  })
  afterAll(async () => {
    await browser.close()
    await site.stop()
  })

  /** Opened, set up, and watched for anything asked of another site. */
  async function open(): Promise<{ page: Page; elsewhere: string[]; complaints: string[] }> {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
    context.setDefaultTimeout(20_000)
    const elsewhere: string[] = []
    context.on('request', (request) => {
      if (!/^(blob|data):/.test(request.url()) && !request.url().startsWith(site.origin)) {
        elsewhere.push(request.url())
      }
    })
    const { page, complaints } = await openPage(context, site.origin)
    await setUp(page)
    return { page, elsewhere, complaints }
  }

  it('turns a photographed order into a draft', async () => {
    const buffer = await pictureOf(browser, [
      'Invoice for Okoro',
      '20 bags of cement at 5000 each',
      '3 rolls of wire at 1200 each',
    ])
    const { page, elsewhere, complaints } = await open()
    await page.getByRole('button', { name: 'Photograph a document' }).click()
    await page.getByRole('button', { name: 'Take a photo' }).waitFor()
    await page.locator('input[capture]').setInputFiles({ name: 'order.png', mimeType: 'image/png', buffer })
    await page.getByRole('button', { name: 'Create the draft' }).click()

    await page.waitForURL(/\/edit\//)
    await page.getByRole('button', { name: 'Items' }).first().click()
    await page.getByText(/cement/i).first().waitFor()
    await page.getByText(/wire/i).first().waitFor()
    expect(elsewhere, 'the picture, or a request for the engine, left our site').toEqual([])
    expect(complaints).toEqual([])
    await page.context().close()
  })

  it('makes every word on a screenshot findable, and boxes it', async () => {
    const buffer = await pictureOf(browser, [
      'Request for quotation',
      'Flour Mills of Nigeria, Agbara',
      'Caterpillar forklift',
      'Starter motor 43102-36601-71',
      'Regards, Ngozi 0803 555 0142',
    ])
    const { page, elsewhere } = await open()
    await page.getByRole('button', { name: /Requests/ }).click()
    await page.getByRole('button', { name: /New request/ }).click()
    await page
      .getByRole('dialog')
      .locator('input[type="file"]')
      .first()
      .setInputFiles({ name: 'mail.png', mimeType: 'image/png', buffer })
    await page.getByRole('heading', { name: 'REQ-0001' }).waitFor()
    await page.getByRole('progressbar').waitFor({ state: 'detached' })

    await page.goto(`${site.origin}/requests`)
    const box = page.getByRole('searchbox')
    for (const typed of ['Agbara', '3660171', 'forklift', '08035550142', 'ngozi']) {
      await box.fill(typed)
      await page.getByText('Page 1:').waitFor()
    }
    await page.getByRole('button', { name: /^Pages of REQ-0001/ }).click()
    await page.getByTestId('lit').first().waitFor()
    expect(elsewhere).toEqual([])
    await page.context().close()
  })
})
