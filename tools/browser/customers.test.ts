/** A list of customers out of a spreadsheet, in the finished site. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { BrowserContext, Page } from 'playwright'

import { serveSite } from './site'
import { ENABLED, browserProfile, openPage, setUp } from './walk'

const LIST = ['Customer,Phone number,Address', ...Array.from({ length: 120 }, (_, at) => `Shop ${at + 1},080300${String(at).padStart(5, '0')},"${at + 1} Broad Street, Lagos"`)].join('\n')

describe.skipIf(!ENABLED)('customers from a spreadsheet, in the browser', () => {
  const profile = browserProfile()
  let context: BrowserContext
  let page: Page
  let origin: string
  let stop: () => Promise<void>
  let complaints: string[]

  beforeAll(async () => {
    ;({ origin, stop } = await serveSite())
    context = await profile.start()
    ;({ page, complaints } = await openPage(context, origin))
    await setUp(page)
  }, 60_000)
  afterAll(async () => {
    await context.close()
    await stop()
    profile.forget()
  })

  const choose = async () => {
    await page.goto(`${origin}/customers`)
    await page.locator('input[type=file][accept*=csv]').setInputFiles({ name: 'customers.csv', mimeType: 'text/csv', buffer: Buffer.from(LIST) })
    await page.getByRole('dialog').waitFor()
  }

  it('adds them once, and still has them after a restart', async () => {
    await choose()
    await page.getByRole('dialog').getByRole('button', { name: /120/ }).click()
    await page.getByRole('dialog').waitFor({ state: 'detached' })
    await page.reload()
    await page.getByText('Shop 1', { exact: true }).first().waitFor()
    await choose()
    // Every one of them is there already, so there is nothing to press.
    expect(await page.getByRole('dialog').getByRole('button', { name: /120/ }).count()).toBe(0)
    expect(complaints).toEqual([])
  }, 60_000)
})
