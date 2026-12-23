/**
 * WHAT SOMEBODY SAVED IS STILL THERE (Rule #2, §M).
 *
 * The contract suite proves the engine; only a real browser can prove the file
 * outlives the tab. Each case drives the built site through its own screens.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { serveSite } from './site'
import { ENABLED, browserProfile, openPage, setUp } from './walk'

describe.skipIf(!ENABLED)('records kept in the browser', () => {
  let site: Awaited<ReturnType<typeof serveSite>>
  beforeAll(async () => {
    site = await serveSite()
  })
  afterAll(() => site.stop())

  it('survive a reload, a restart, and the browser being killed', async () => {
    const profile = browserProfile()
    let context = await profile.start()
    const opened = await openPage(context, site.origin)
    let page = opened.page
    await setUp(page)
    const invoices = () => page.getByRole('button', { name: /Invoices$/ })
    await invoices().click()
    await page.getByRole('button', { name: /New invoice/ }).first().click()
    await page.getByRole('button', { name: 'Edit reference' }).waitFor()

    await page.goto(site.origin)
    await page.getByRole('button', { name: /^1\s*Invoices$/ }).waitFor()
    await page.reload()
    await page.getByRole('button', { name: /^1\s*Invoices$/ }).waitFor()
    expect(opened.complaints).toEqual([])
    await context.close()

    context = await profile.start()
    ;({ page } = await openPage(context, site.origin))
    await page.getByRole('button', { name: /^1\s*Invoices$/ }).waitFor()
    await invoices().click()
    await page.getByRole('button', { name: /New invoice/ }).first().click()
    await page.getByRole('button', { name: 'Edit reference' }).waitFor()

    // Not closed: killed, the moment the screen says the record exists.
    const crashed = page.waitForEvent('crash').catch(() => undefined)
    await page.goto('chrome://crash').catch(() => undefined)
    await crashed
    await context.close().catch(() => undefined)

    context = await profile.start()
    ;({ page } = await openPage(context, site.origin))
    await page.getByRole('button', { name: /^2\s*Invoices$/ }).waitFor()
    await context.close()
    profile.forget()
  })

  it('and so is how far somebody got in setting up', async () => {
    const profile = browserProfile()
    const context = await profile.start()
    const { page } = await openPage(context, site.origin)
    await page.getByRole('button', { name: 'Get started' }).click()
    await page.getByLabel('Business name').fill('Sola Ventures')
    await page.reload()
    expect(await page.getByLabel('Business name').inputValue()).toBe('Sola Ventures')
    await page.getByRole('button', { name: 'Save and continue' }).click()
    await page.reload()
    await page.getByRole('button', { name: 'Continue' }).click()
    await page.getByRole('button', { name: 'Go to Home first' }).click()
    await page.getByText('Sola Ventures').first().waitFor()
    await context.close()
    profile.forget()
  })

  it('are held by one tab at a time, and move when asked', async () => {
    const profile = browserProfile()
    const context = await profile.start()
    const first = await openPage(context, site.origin)
    await setUp(first.page)

    const second = await openPage(context, site.origin)
    await second.page.getByRole('heading', { name: /open in another tab/ }).waitFor()
    /*
     * There and back, twice. The tab letting go once went straight back for
     * the records, which only shows on the SECOND handover.
     */
    for (const [to, from] of [[second, first], [first, second], [second, first], [first, second]] as const) {
      await to.page.getByRole('button', { name: 'Use it here' }).click()
      await to.page.getByRole('searchbox').waitFor()
      await from.page.getByRole('heading', { name: /open in another tab/ }).waitFor()
    }
    await context.close()
    profile.forget()
  })
})
