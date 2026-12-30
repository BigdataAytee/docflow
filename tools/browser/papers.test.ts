/**
 * EVERY DESIGN, AS A FILE: made the way a person makes it, picked by hand and
 * saved as a PDF, with the four documents taken in turn. The words, the money
 * and the number have to be on each.
 */
import { copyFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import type { Browser, Page } from 'playwright'
import { chromium } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { launchOptions } from '../sweeps/serve'
import { serveSite } from './site'
import { ENABLED, openPage, pdfText, setUp } from './walk'

/* By its path: it belongs to the app, not to the tools. */
const { designsFor } = (await import(join(process.cwd(), 'src/pdf/templates.ts'))) as { readonly designsFor: (business: null) => readonly { readonly name: string }[] }
/* What anybody has. The letterhead is made into a file in `assistant.test.ts`, by the business it belongs to. */
const TEMPLATES = designsFor(null)

const KEEP = process.env['KEEP_SHOTS']
const TYPES = ['quotation', 'invoice', 'receipt', 'waybill'] as const

describe.skipIf(!ENABLED)('every design as a PDF', () => {
  let site: Awaited<ReturnType<typeof serveSite>>
  let browser: Browser
  let page: Page
  let complaints: string[]
  const button = (name: string | RegExp) => page.getByRole('button', { name })

  beforeAll(async () => {
    site = await serveSite()
    browser = await chromium.launch(launchOptions())
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
    context.setDefaultTimeout(8_000)
    ;({ page, complaints } = await openPage(context, site.origin))
    await setUp(page)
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
  }, 60_000)
  afterAll(async () => {
    await browser.close()
    await site.stop()
  })

  it.each(TEMPLATES.map((each, at) => [each.name, TYPES[at % 4] ?? 'invoice', at >= 4] as const))('%s, on the %s', async (name, type, isAgain) => {
    if (type === 'receipt') {
      await page.goto(`${site.origin}/new/receipt`)
      await button('New sale / cash payment').click()
      await page.getByLabel('Received from').fill('Okoro & Sons')
      await page.getByLabel('How much came in?').fill('50000')
      await button('Record it').click()
      await page.waitForURL(/\/edit\//)
    } else {
      await page.goto(`${site.origin}/new/${type}`)
      await page.waitForURL(/\/edit\//)
      await button(/Choose who/).click()
      await page.getByText('Okoro & Sons').first().click()
      if (type === 'waybill') {
        await page.getByLabel(/address/i).first().fill('12 Creek Road, Apapa')
        await button(/^Dispatch: /).click()
        await button(/15/).first().click()
      }
      await button(/^(Items|Goods)$/).first().click()
      await page.getByLabel('Description').fill('Bags of cement')
      await page.getByLabel('Qty').fill('10')
      if (type !== 'waybill') await page.getByLabel('Unit price').fill('5000')
      await button('Add').first().click()
    }
    await button('Design').first().click()
    await button(new RegExp(`^${name}`)).first().click()
    await button('Review').first().click()
    await button(/^Save /).click()
    // The very same goods to the same customer today, once more: it asks.
    if (isAgain && type !== 'receipt') await button('Issue this one too').click()
    await page.waitForURL(/\/doc\//)
    await page.getByText(new RegExp(`${name} · A4`)).waitFor()
    await button('Share PDF').first().click()
    const coming = page.waitForEvent('download')
    await button('Save the PDF').click()
    const path = (await (await coming).path()) as string
    expect(TEMPLATES).toHaveLength(15)
    // The button for it alone gives the very same file.
    await button('Cancel').click()
    if (!(await button('Download PDF').isVisible())) await button('More').click()
    const again = page.waitForEvent('download')
    await button('Download PDF').click()
    expect(readFileSync((await (await again).path()) as string).equals(readFileSync(path))).toBe(true)
    if (KEEP !== undefined) copyFileSync(path, `${KEEP}/paper-${name}.pdf`)
    const words = pdfText(path)
    for (const word of ['Okoro & Sons', 'Sola Ventures', { quotation: 'QUO-', invoice: 'INV-', receipt: 'REC-', waybill: 'WAY-' }[type]]) expect(words).toContain(word)
    if (type === 'waybill') expect(words).not.toContain('₦')
    else expect(words).toContain('₦50,000.00')
    expect(complaints).toEqual([])
  })
})
