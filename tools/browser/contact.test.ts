/**
 * A BUSINESS CARD GIVEN TO THE CHAT, signed in, in a real browser: a photo of
 * one, and a contact file, save themselves, and the second is not a second
 * customer. What the model says is scripted; the rest is real.
 */
import type { BrowserContext, Page } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { COMPANY, type Tables, buildForAccount, dropFile, signedIn, workerAnswers } from './account'
import { cameraPhoto } from './photo'
import { serveSite } from './site'
import { ENABLED, browserProfile, openPage } from './walk'

const SHOTS = process.env['KEEP_SHOTS']

describe.skipIf(!ENABLED)('a contact given to the chat', () => {
  const profile = browserProfile()
  const tables: Tables = { companies: [{ id: COMPANY, name: 'Sola Ventures', locale_region: 'NG', locale_language: 'en', currency: 'NGN' }], customers: [] }
  let context: BrowserContext
  let page: Page
  let complaints: string[]
  let origin: string
  let stop: () => Promise<void>
  let asked = 0
  const kept = () => tables['customers'] ?? []
  const shot = async (name: string): Promise<void> => void (SHOTS === undefined || (await page.screenshot({ path: `${SHOTS}/${name}.png` })))

  beforeAll(async () => {
    const site = await serveSite({ site: buildForAccount() })
    origin = site.origin
    stop = site.stop
    context = await profile.start()
    await signedIn(context, tables, {})
    await workerAnswers(context, '/api/assistant', (_body, method) => {
      if (method !== 'GET') asked += 1
      return { ok: true, on: true, owner: true, spent: 0, limit: 10_000 }
    })
    await workerAnswers(context, '/api/read', (_body, method) =>
      method === 'GET'
        ? { ok: true, on: true, owner: true, spent: 0, limit: 10_000 }
        : { ok: true, read: { lines: [], contact: { name: 'Bola Ade', company: 'Lekki Farms Ltd', role: 'Buyer', phone: '0803 222 1111' } }, spent: 90, limit: 10_000 },
    )
    ;({ page, complaints } = await openPage(context, origin))
  }, 120_000)
  afterAll(async () => {
    await context.close()
    await stop()
    profile.forget()
  })

  it('saves a photographed card, and adds a contact file to the same customer', async () => {
    const photo = Buffer.from(await cameraPhoto(page), 'base64')
    await page.goto(`${origin}/assistant`)
    await page.getByRole('textbox', { name: 'Ask anything' }).waitFor()
    await dropFile(page, 'card.jpg', 'image/jpeg', photo)
    await page.getByRole('region', { name: 'Saved to your customers' }).waitFor()
    expect(kept()).toMatchObject([{ name: 'Lekki Farms Ltd', kind: 'company', phone: '0803 222 1111', private_note: 'Bola Ade, Buyer' }])
    await shot('contact-saved')

    await dropFile(page, 'bola.vcf', 'text/vcard', Buffer.from('BEGIN:VCARD\r\nVERSION:3.0\r\nFN:Bola Ade\r\nTEL:+2348032221111\r\nEMAIL:bola@farm.example\r\nEND:VCARD'))
    const card = page.getByRole('region', { name: 'Updated Lekki Farms Ltd, who you had already' })
    await card.getByText('bola@farm.example').waitFor()
    expect(kept()).toHaveLength(1)
    await shot('contact-updated')

    await card.getByRole('button', { name: 'Undo' }).click()
    await page.getByText('Lekki Farms Ltd is back as before').waitFor()
    await expect.poll(() => kept()[0]?.['email'] ?? null).toBeNull()
    expect(asked).toBe(0)
    expect(complaints).toEqual([])
  }, 60_000)
})
