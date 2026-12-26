/** The lock in the finished site, with a pretend fingerprint reader. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { BrowserContext, CDPSession, Page } from 'playwright'

import { serveSite } from './site'
import { ENABLED, browserProfile, openPage, setUp } from './walk'

describe.skipIf(!ENABLED)('the lock, in the browser', () => {
  const profile = browserProfile()
  let context: BrowserContext
  let page: Page
  let origin: string
  let stop: () => Promise<void>
  let device: CDPSession
  let reader: string

  beforeAll(async () => {
    ;({ origin, stop } = await serveSite())
    context = await profile.start()
    ;({ page } = await openPage(context, origin))
    device = await context.newCDPSession(page)
    await device.send('WebAuthn.enable')
    ;({ authenticatorId: reader } = await device.send('WebAuthn.addVirtualAuthenticator', {
      options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
    }))
    await setUp(page)
  }, 60_000)
  afterAll(async () => {
    await context.close()
    await stop()
    profile.forget()
  })

  it('keeps the wrong finger out and lets the right one in, and draws nothing before it', async () => {
    await page.goto(`${origin}/settings/data`)
    const lock = page.getByRole('switch', { name: 'Lock DocFlow' })
    await lock.click()
    await page.waitForFunction(() => document.querySelector('[role=switch][aria-checked=true][aria-label="Lock DocFlow"]') !== null || localStorage.getItem('docflow.lock') !== null)

    await page.goto(`${origin}/`)
    await page.getByRole('dialog', { name: 'DocFlow is locked' }).waitFor()
    expect(await page.getByText('Sola Ventures').count()).toBe(0)

    await device.send('WebAuthn.setUserVerified', { authenticatorId: reader, isUserVerified: false })
    await page.getByRole('button', { name: 'Unlock' }).click()
    await page.getByText('That did not open it. Try again.').waitFor()
    expect(await page.getByText('Sola Ventures').count()).toBe(0)

    await device.send('WebAuthn.setUserVerified', { authenticatorId: reader, isUserVerified: true })
    await page.getByRole('button', { name: 'Unlock' }).click()
    await page.getByText('Sola Ventures').first().waitFor()
  }, 60_000)
})
