/**
 * THE APP WITH NO CONNECTION AT ALL, once it has been used with one.
 *
 * The server is stopped, not throttled: anything still asked of it fails.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { type BrowserContext, chromium } from 'playwright'

import { launchOptions } from '../sweeps/serve'
import { serveSite } from './site'
import { ENABLED, browserProfile, openPage, setUp } from './walk'

async function orderPicture(): Promise<Buffer> {
  const browser = await chromium.launch(launchOptions())
  const page = await browser.newPage({ viewport: { width: 720, height: 400 } })
  await page.setContent(
    '<body style="margin:40px;font:26px/2 Arial;white-space:pre">Invoice for Okoro\n20 bags of cement at 5000 each</body>',
  )
  const picture = await page.screenshot()
  await browser.close()
  return picture
}

describe.skipIf(!ENABLED)('with no connection', () => {
  const profile = browserProfile()
  let context: BrowserContext
  let origin: string
  let picture: Buffer

  beforeAll(async () => {
    picture = await orderPicture()
    const site = await serveSite()
    origin = site.origin
    context = await profile.start()
    const { page, complaints } = await openPage(context, origin)
    await setUp(page)
    await page.evaluate('navigator.serviceWorker.ready.then(() => true)')
    const kept = () => page.evaluate("caches.open('docflow-engines').then((c) => c.keys()).then((k) => k.length)")
    expect(await kept(), 'an engine nobody has used was fetched').toBe(0)
    // Used once with a connection, and kept from then on.
    await page.getByRole('button', { name: 'Photograph a document' }).click()
    await page.getByRole('button', { name: 'Take a photo' }).waitFor()
    await page.locator('input[capture]').setInputFiles({ name: 'o.png', mimeType: 'image/png', buffer: picture })
    await page.getByRole('button', { name: 'Create the draft' }).waitFor({ timeout: 30_000 })
    expect(await kept()).toBe(3)
    expect(complaints).toEqual([])
    await context.close()
    await site.stop()
    // A new start of the browser, as the next morning would be.
    context = await profile.start()
  }, 90_000)

  // One tab holds the records, so a failed test must not leave its own open.
  afterEach(async () => {
    for (const page of context.pages()) if (page.url().startsWith(origin)) await page.close()
  })

  afterAll(async () => {
    await context.close()
    profile.forget()
  })

  it('opens, on any address, with the records it had', async () => {
    const { page } = await openPage(context, `${origin}/settings`)
    await page.getByRole('heading', { name: 'Settings' }).waitFor()
    await page.goto(origin)
    await page.getByText('Sola Ventures').first().waitFor()
  })

  it('scans an order into a draft, and keeps the draft', async () => {
    const { page } = await openPage(context, origin)
    await page.getByRole('button', { name: 'Photograph a document' }).click()
    await page.getByRole('button', { name: 'Take a photo' }).waitFor()
    await page.locator('input[capture]').setInputFiles({ name: 'o.png', mimeType: 'image/png', buffer: picture })
    await page.getByRole('button', { name: 'Create the draft' }).click()
    await page.waitForURL(/\/edit\//)
    await page.reload()
    await page.getByRole('button', { name: 'Items' }).first().click()
    await page.getByText(/cement/i).first().waitFor()
  })

  /** What the phone's share sheet does: a form post, from outside the app. */
  it('turns a picture shared from another app into a request', async () => {
    const { page } = await openPage(context, origin)
    await page.evaluate(`(() => {
      const bytes = Uint8Array.from(atob('${picture.toString('base64')}'), (c) => c.charCodeAt(0))
      const form = Object.assign(document.createElement('form'), {
        method: 'post', action: '/share', enctype: 'multipart/form-data',
      })
      const input = Object.assign(document.createElement('input'), { type: 'file', name: 'pictures' })
      const files = new DataTransfer()
      files.items.add(new File([bytes], 'mail.png', { type: 'image/png' }))
      input.files = files.files
      form.append(input)
      document.body.append(form)
      form.submit()
    })()`)
    await page.getByRole('heading', { name: 'REQ-0001' }).waitFor({ timeout: 20_000 })
  })
})
