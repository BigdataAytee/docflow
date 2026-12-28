/** `tools/update.ts` lets go of an old copy at once, and of nothing else. */
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { expect, it } from 'vitest'

import { UPDATE } from '../update'
import { serveSite } from './site'
import { ENABLED, browserProfile, openPage, setUp } from './walk'

it.skipIf(!ENABLED)('opens the newest app at the first go, with the records still there', async () => {
  const site = mkdtempSync(join(tmpdir(), 'docflow-site-'))
  cpSync(process.env.OLD_SITE ?? join(process.cwd(), 'dist'), site, { recursive: true })
  const { origin, stop } = await serveSite({ site })
  const profile = browserProfile()
  const context = await profile.start()
  try {
    const { page } = await openPage(context, origin)
    await setUp(page)
    await page.evaluate('navigator.serviceWorker.ready.then(() => true)')
    await expect.poll(() => page.evaluate('navigator.serviceWorker.controller !== null')).toBe(true)

    // The next version, whose own worker is not looked at: only the address is relied on.
    cpSync(join(process.cwd(), 'dist'), site, { recursive: true })
    const index = readFileSync(join(process.cwd(), 'dist/index.html'), 'utf8')
    writeFileSync(join(site, 'index.html'), index.replace('<head>', '<head><meta name="made" content="new">'))
    await page.reload()
    expect(await page.locator('meta[name=made]').count(), 'the old copy was not held on to, so this proves nothing').toBe(0)

    await page.goto(`${origin}${UPDATE}.html`)
    await page.waitForURL(`${origin}/`)
    await page.getByText('Sola Ventures').first().waitFor()
    expect(await page.locator('meta[name=made]').count()).toBe(1)
  } finally {
    await context.close()
    await stop()
    profile.forget()
    rmSync(site, { recursive: true, force: true })
  }
}, 60_000)
