/**
 * EVERY PLACE THAT SHOWS A RECORD, after that record changes.
 *
 * The finished site, real storage, one person. Each check changes one thing
 * and reads it back on every screen that shows it, then once more after the
 * browser has been closed: a link that breaks on one screen breaks here.
 */
import { readFileSync } from 'node:fs'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { BrowserContext, Page } from 'playwright'

import { serveSite } from './site'
import { ENABLED, browserProfile, openPage, setUp } from './walk'

describe.skipIf(!ENABLED)('records and everywhere they show', () => {
  const profile = browserProfile()
  let context: BrowserContext
  let page: Page
  let origin: string
  let stop: () => Promise<void>
  let complaints: string[]

  const button = (name: string | RegExp) => page.getByRole('button', { name })
  const text = async (path: string): Promise<string> => {
    await page.goto(origin + path)
    await page.locator('main, nav').first().waitFor()
    await page.waitForTimeout(500)
    return page.locator('body').innerText()
  }

  beforeAll(async () => {
    const site = await serveSite()
    origin = site.origin
    stop = site.stop
    context = await profile.start()
    ;({ page, complaints } = await openPage(context, origin))
    await setUp(page)
    await page.goto(`${origin}/customers`)
    await button(/Add your first/).click()
    await page.getByLabel(/name/i).first().fill('Okoro & Sons')
    await button(/^Save/).click()
    await page.waitForURL(/customers\/.+/)
  }, 60_000)

  afterAll(async () => {
    await context.close()
    await stop()
    profile.forget()
  })

  /** Filled as fast as a phone's autofill: the account number used to go. */
  it('keeps every bank box, however fast they are filled', async () => {
    await page.goto(`${origin}/settings/payment`)
    await button(/Bank transfer/).click()
    await page.getByLabel(/^Bank$/).fill('GTBank')
    await page.getByLabel(/Account number/).fill('0123456789')
    await page.getByLabel(/Account name/).fill('Sola Ventures')
    await button('Save and close').click()
    await page.waitForTimeout(1000)
    await page.reload()
    await button(/Bank transfer.*On/).click()
    for (const [label, value] of [[/^Bank$/, 'GTBank'], [/Account number/, '0123456789'], [/Account name/, 'Sola Ventures']] as const) {
      expect(await page.getByLabel(label).inputValue()).toBe(value)
    }
  })

  it('shows one bill, and then what is left of it, the same everywhere', async () => {
    await page.goto(`${origin}/new/invoice`)
    await page.waitForURL(/edit/)
    const draft = page.url()
    await button(/Choose who/).click()
    await page.getByText('Okoro & Sons').first().click()
    await button('Items').first().click()
    await page.getByLabel('Description').fill('Bags of cement')
    await page.getByLabel('Qty').fill('10')
    await page.getByLabel('Unit price').fill('5000')
    await button('Add').first().click()
    // Nothing else pressed: a pause is all it takes to be saved.
    await page.waitForTimeout(1500)

    // A draft is worth its lines, in the list and in the search alike.
    expect(await text('/list/invoice')).toContain('₦50,000.00')
    await page.goto(origin)
    await page.getByRole('searchbox').fill('cement')
    await page.getByText('Draft · ₦50,000.00').waitFor()

    await page.goto(draft)
    await button('Review').first().click()
    await button(/^Save /).click()
    await page.waitForURL(/doc\//)
    const invoice = new URL(page.url()).pathname
    expect(await text(invoice)).toMatch(/GTBank[\s\S]*0123456789[\s\S]*Sola Ventures/)
    expect(await text('/')).toContain('₦50,000.00')

    await page.goto(origin + invoice)
    await button('Record a payment').last().click()
    await page.locator('input[inputmode=decimal]').last().fill('20000')
    await button('Record it').click()
    await page.getByText('Payment saved').waitFor()

    const agree = async () => {
      expect(await text('/')).toContain('₦30,000.00')
      expect(await text('/customers')).toContain('Owes ₦30,000.00')
      const business = await text('/analytics')
      expect(business).toMatch(/Not due yet\s+₦30,000\.00/)
      expect(business).toMatch(/Bags of cement\s+₦50,000\.00/)
      expect(business).toMatch(/In\s+₦20,000\.00/)
    }
    await agree()
    await context.close()
    context = await profile.start()
    ;({ page, complaints } = await openPage(context, origin))
    await agree()
  }, 60_000)

  it('saves the whole backup as a file', async () => {
    await page.goto(`${origin}/settings/data`)
    const [download] = await Promise.all([page.waitForEvent('download'), button(/Export all/).click()])
    expect(download.suggestedFilename()).toMatch(/^docflow-export-.*\.json$/)
    const kept = JSON.parse(readFileSync(await download.path(), 'utf8')) as {
      meta: { counts: Record<string, number> }
      documents: unknown[]
    }
    expect(kept.meta.counts).toMatchObject({ customers: 1, documents: 3, payments: 1, requests: 0 })
    expect(kept.documents).toHaveLength(3)
    await page.getByText(`Exported everything as ${download.suggestedFilename()}`).waitFor()
  })

  it('complained about nothing', () => {
    expect(complaints).toEqual([])
  })
})
