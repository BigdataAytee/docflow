/**
 * A NEW VERSION REACHES A TAB THAT IS NEVER CLOSED.
 *
 * On a phone nobody closes one. The app used to wait for it, and its owner was
 * told the assistant "is not set up yet" by a version replaced days before.
 */
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { BrowserContext, Page } from 'playwright'

import { serveSite } from './site'
import { ENABLED, browserProfile, openPage, setUp } from './walk'

describe.skipIf(!ENABLED)('a newer version', () => {
  const profile = browserProfile()
  const site = mkdtempSync(join(tmpdir(), 'docflow-site-'))
  let context: BrowserContext
  let origin: string
  let stop: () => Promise<void>

  /** The same app with another name, as the next deploy would be. */
  const deploy = (name: string): void => {
    const index = readFileSync(join(process.cwd(), 'dist/index.html'), 'utf8')
    writeFileSync(join(site, 'index.html'), index.replace('<head>', `<head><meta name="made" content="${name}"><link rel="author" href="/assets/${name}.js">`))
    const worker = readFileSync(join(process.cwd(), 'dist/sw.js'), 'utf8')
    writeFileSync(join(site, 'sw.js'), worker.replace(/docflow-app-\w+/, `docflow-app-${name}`))
  }
  const made = (page: Page) => page.evaluate("document.querySelector('meta[name=made]').content").catch(() => 'moving')
  const kept = (page: Page) => page.evaluate("caches.keys().then((all) => all.filter((n) => n.startsWith('docflow-app-')))")
  const look = (page: Page) => page.evaluate("navigator.serviceWorker.getRegistration().then((r) => r.update()).then(() => true)")

  beforeAll(async () => {
    cpSync(join(process.cwd(), 'dist'), site, { recursive: true })
    deploy('one')
    const served = await serveSite({ site })
    ;({ origin, stop } = served)
    context = await profile.start()
  }, 30_000)
  afterAll(async () => {
    await context.close()
    await stop()
    profile.forget()
    rmSync(site, { recursive: true, force: true })
  })

  it('waits for what somebody is doing, then moves on by itself, and drops the oldest', async () => {
    const { page, complaints } = await openPage(context, origin)
    await setUp(page)
    await page.evaluate('navigator.serviceWorker.ready.then(() => true)')
    await expect.poll(() => page.evaluate('navigator.serviceWorker.controller !== null')).toBe(true)
    expect(await made(page)).toBe('one')

    // Somebody is looking for a customer.
    const box = page.getByRole('textbox').or(page.getByRole('searchbox')).first()
    await page.getByRole('link', { name: 'Customers' }).first().click()
    await box.fill('Oko')
    deploy('two')
    await look(page)
    await expect.poll(() => kept(page), { timeout: 15_000 }).toEqual(['docflow-app-one', 'docflow-app-two'])
    await page.waitForTimeout(3_000)
    expect(await made(page), 'the page was changed under somebody').toBe('one')
    expect(await box.inputValue()).toBe('Oko')

    await page.getByRole('link', { name: 'Home' }).first().click()
    await expect.poll(() => made(page), { timeout: 15_000 }).toBe('two')
    await page.getByText('Sola Ventures').first().waitFor()

    deploy('three')
    await look(page)
    await expect.poll(() => made(page), { timeout: 15_000 }).toBe('three')
    expect(await kept(page)).toEqual(['docflow-app-two', 'docflow-app-three'])

    // Here before Home is: the browser looks by itself as a page opens.
    await page.getByText('Sola Ventures').first().waitFor()
    deploy('four')
    await page.reload({ waitUntil: 'commit' })
    await look(page)
    await expect.poll(() => made(page), { timeout: 15_000 }).toBe('four')

    // Whoever lives in the chat is never on Home, and was left on an old one for days (29 Dec 2026).
    await page.goto(`${origin}/assistant`)
    deploy('five')
    await look(page)
    await expect.poll(() => made(page), { timeout: 15_000 }).toBe('five')
    expect(new URL(page.url()).pathname).toBe('/assistant')

    // One that took over before the page was listening: nobody is told twice, and it was never found out.
    await page.addInitScript("navigator.serviceWorker.addEventListener('controllerchange', (event) => event.stopImmediatePropagation())")
    await page.reload()
    deploy('six')
    await look(page)
    await expect.poll(() => kept(page), { timeout: 15_000 }).toEqual(['docflow-app-five', 'docflow-app-six'])
    await page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    await expect.poll(() => made(page), { timeout: 15_000 }).toBe('six')
    // And it stays there: one that thought itself behind for ever would open again and again.
    await page.evaluate('window.stayed = true')
    await page.waitForTimeout(5_000)
    expect(await page.evaluate('window.stayed')).toBe(true)
    expect(complaints).toEqual([])
  }, 90_000)
})
