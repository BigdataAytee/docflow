/**
 * A PHOTO OF AN ENQUIRY, signed in, in a real browser: it is sent small, what
 * it asks for is shown and not saved, and one tap puts it on the request.
 *
 * What the model says is scripted. The photo, the making small, the words read
 * here, the rows written and the policy the host sends are all real.
 */
import type { BrowserContext, Page } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { COMPANY, type Tables, buildForAccount, dropFile, signedIn, workerAnswers } from './account'
import { cameraPhoto } from './photo'
import { serveSite } from './site'
import { ENABLED, browserProfile, openPage } from './walk'

const SHOTS = process.env['KEEP_SHOTS']

describe.skipIf(!ENABLED)('a photo of an enquiry', () => {
  const profile = browserProfile()
  const tables: Tables = { companies: [{ id: COMPANY, name: 'Sola Ventures', locale_region: 'NG', locale_language: 'en', currency: 'NGN' }] }
  const sent: string[] = []
  let context: BrowserContext
  let page: Page
  let complaints: string[]
  let origin: string
  let stop: () => Promise<void>
  const button = (name: string | RegExp) => page.getByRole('button', { name })
  const shot = async (name: string): Promise<void> => void (SHOTS === undefined || (await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true })))

  beforeAll(async () => {
    const site = await serveSite({ site: buildForAccount() })
    origin = site.origin
    stop = site.stop
    context = await profile.start()
    await signedIn(context, tables, {})
    await workerAnswers(context, '/api/assistant', () => ({ ok: true, on: true, owner: true, spent: 0, limit: 10_000 }))
    await workerAnswers(context, '/api/read', (body, method) => {
      if (method === 'GET') return { ok: true, on: true, owner: true, spent: 0, limit: 10_000 }
      sent.push((body as { picture: string }).picture)
      if (sent.length === 1) return { ok: false, reason: 'spent' }
      return {
        ok: true,
        read: { buyer: 'Kano Flour Mills', reference: 'RFQ-80600', deadline: '03/04/2027', lines: [{ item_number: '32A66-10101', description: 'STARTER MOTOR', quantity: 2, unit: 'NOS' }, { description: 'FAN BELT' }] },
        spent: 90,
        limit: 10_000,
      }
    })
    ;({ page, complaints } = await openPage(context, origin))
  }, 120_000)
  afterAll(async () => {
    await context.close()
    await stop()
    profile.forget()
  })

  it('says so when it cannot be read today, and is kept and searchable all the same', async () => {
    const photo = Buffer.from(await cameraPhoto(page), 'base64')
    await page.goto(`${origin}/requests`)
    await page.getByRole('searchbox').waitFor()
    await dropFile(page, 'photo.jpg', 'image/jpeg', photo)
    await page.getByText(/Today’s free reading is used up/).waitFor()
    await expect.poll(() => JSON.stringify(tables['requests'] ?? []), { timeout: 30_000 }).toContain('cement')
    expect(sent[0]).toMatch(/^data:image\/jpeg;base64,/)
    expect(sent[0]?.length, 'sent as large as it came').toBeLessThan(1_500_000)
    await shot('details-spent')
  }, 60_000)

  it('shows what it asks for, and saves it on a tap', async () => {
    await button('Read the details now').click()
    const card = page.getByRole('region', { name: 'Is this right?' })
    await card.getByText('32A66-10101').waitFor()
    await card.getByText(/“03\/04\/2027”, which could be two dates/).waitFor()
    expect((tables['requests'] ?? [])[0]).toMatchObject({ line_items: [] })
    await shot('details-offered')
    await button('Yes, use this').click()
    await expect.poll(() => (tables['requests'] ?? [])[0]).toMatchObject({ buyer_name: 'Kano Flour Mills', buyer_reference: 'RFQ-80600' })
    expect((tables['requests'] ?? [])[0]?.['line_items']).toHaveLength(2)
    await page.getByRole('heading', { name: 'RFQ-80600' }).waitFor()
    await shot('details-used')
    expect(complaints).toEqual([])
  })
})
