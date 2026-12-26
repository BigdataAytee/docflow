/**
 * An order delivered in two trips, in the finished site with real storage.
 *
 * What is still to go is worked out, never written down, so it has to come out
 * the same after the browser has been closed.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { BrowserContext, Page } from 'playwright'

import { serveSite } from './site'
import { ENABLED, browserProfile, openPage, pdfText, setUp } from './walk'

describe.skipIf(!ENABLED)('goods owed, in the browser', () => {
  const profile = browserProfile()
  let context: BrowserContext
  let page: Page
  let origin: string
  let stop: () => Promise<void>
  let complaints: string[]
  let invoice = ''

  const button = (name: string | RegExp) => page.getByRole('button', { name })
  const looks = async (name: string) => {
    const to = process.env.LOOK
    if (to !== undefined) await page.screenshot({ path: `${to}/${name}.png` })
  }
  const pdf = async (): Promise<string> => {
    await button(/Share|PDF/).first().click()
    const coming = page.waitForEvent('download')
    await button('Save the PDF').click()
    return pdfText((await (await coming).path()) as string)
  }

  beforeAll(async () => {
    const site = await serveSite()
    ;({ origin, stop } = site)
    context = await profile.start()
    ;({ page, complaints } = await openPage(context, origin))
    await setUp(page)
    // Nothing is issued until there is a way to be paid.
    await page.goto(`${origin}/settings/payment`)
    await button(/Bank transfer/).click()
    await page.getByLabel(/^Bank$/).fill('GTBank')
    await page.getByLabel(/Account number/).fill('0123456789')
    await page.getByLabel(/Account name/).fill('Sola Ventures')
    await button('Save and close').click()
    await page.waitForTimeout(1000)
    await page.goto(`${origin}/customers`)
    await button(/Add your first/).click()
    await page.getByLabel(/name/i).first().fill('Golden Sugar')
    await page.getByLabel(/address/i).first().fill('1 Broad Street, Lagos')
    await button(/^Save/).click()
    await page.waitForURL(/customers\/.+/)

    await page.goto(`${origin}/new/invoice`)
    await page.waitForURL(/edit/)
    await button(/Choose who/).click()
    await page.getByText('Golden Sugar').first().click()
    await button('Items').first().click()
    for (const [name, many] of [['Alternator', '4'], ['Starter motor', '1']] as const) {
      await page.getByLabel('Description').fill(name)
      await page.getByLabel('Qty').fill(many)
      await page.getByLabel('Unit price').fill('5000')
      await button('Add').first().click()
    }
    await button('Review').first().click()
    await button(/^Save /).click()
    await page.waitForURL(/doc\//)
    invoice = new URL(page.url()).pathname
  }, 60_000)

  afterAll(async () => {
    await context.close()
    await stop()
    profile.forget()
  })

  it('sends four of five, says what is to follow, and still knows after a restart', async () => {
    await page.getByText('0 of 5 items delivered · 5 still to go').waitFor()
    await button('Make waybill').click()
    await page.getByLabel('Quantity: Alternator').waitFor()
    // Five of the four that were ordered.
    await page.getByLabel('Quantity: Alternator').fill('5')
    await page.getByText('Only 4 left to deliver. 4 ordered, 0 already gone.').waitFor()
    await page.getByLabel('Quantity: Alternator').fill('4')
    await button('Remove: Starter motor').click()
    await page.getByText('Not on this one').waitFor()
    await looks('making')
    await button(/^Save waybill/).click()
    await page.waitForURL(/doc\//)
    await page.getByRole('region', { name: 'Everything on this job' }).waitFor()
    await looks('waybill')
    const first = await pdf()
    expect(first).toMatch(/Still to follow[\s\S]*Starter motor/)
    expect(first).not.toMatch(/₦|5,000/)

    await context.close()
    context = await profile.start()
    ;({ page, complaints } = await openPage(context, origin))
    await page.goto(origin + invoice)
    await page.getByText('4 of 5 items delivered · 1 still to go').waitFor()
    await looks('invoice')
    await page.goto(origin)
    await button('Awaiting delivery: 1 order with goods still to go').waitFor()
    await looks('home')
    await button(/^Awaiting delivery/).click()
    await button('Say why: Starter motor').click()
    await page.getByLabel('Why Starter motor has not gone').fill('Waiting on the supplier in Kano')
    await page.keyboard.press('Enter')
    await page.getByText('Waiting on the supplier in Kano').waitFor()
    await page.reload()
    await page.getByText('Waiting on the supplier in Kano').waitFor()
    await looks('awaiting')
  }, 60_000)

  it('sends the last one from the list, and the order is complete', async () => {
    await page.goto(`${origin}/deliveries`)
    await button('Make waybill').click()
    expect(await page.getByLabel('Quantity: Starter motor').inputValue()).toBe('1')
    await button(/^Save waybill/).click()
    await page.waitForURL(/doc\//)
    const second = new URL(page.url()).pathname
    const words = await pdf()
    expect(words).toContain('Order complete')
    expect(words).not.toContain('Still to follow')
    await page.goto(`${origin}/deliveries`)
    await page.getByText('Nothing waiting').waitFor()

    // Every paper of it, from the invoice, and back.
    await page.goto(origin + invoice)
    const job = page.getByRole('region', { name: 'Everything on this job' })
    await job.waitFor()
    expect(await job.getByRole('button', { name: /^Waybill/ }).count()).toBe(2)
    await job.scrollIntoViewIfNeeded()
    await looks('job')
    await job.getByRole('button', { name: /^Waybill/ }).last().click()
    await page.waitForURL(origin + second)
    await job.getByRole('button', { name: /^Invoice/ }).click()
    await page.waitForURL(origin + invoice)
    expect(complaints).toEqual([])
  }, 60_000)
})
