/// <reference lib="dom" />
/**
 * A POOR CONNECTION (owner, 28 Dec 2026): the browser's own "Slow 3G", 400
 * kilobits a second and two seconds there and back, on a slow phone, with an
 * account and a year of records. What is on the screen, and when.
 *
 * The line is the server's, so that the workers share it, and the records'
 * server answers as late as everything else. `SITE_ACCOUNT` measures another
 * build, `SPEED=report` prints without holding anything to a budget.
 */
import type { BrowserContext, Page } from 'playwright'
import { afterAll, describe, expect, it } from 'vitest'

import { COMPANY, type Tables, buildForAccount, recordsServer, signedIn, workerAnswers } from './account'
import { serveSite } from './site'
import { ENABLED, browserProfile } from './walk'

const REPORT = process.env['SPEED'] === 'report'
const SLOW_3G = { mbps: 0.4, latency: 2_000 }
const CPU = 4

const found: string[] = []
const note = (what: string, ms: number): number => {
  found.push(`${what.padEnd(52)} ${Math.round(ms)} ms`)
  return ms
}
const uuid = (kind: string, n: number): string => `c0000000-0000-4000-8000-${kind}${String(n).padStart(8, '0')}`

function year(): Tables {
  const customers = Array.from({ length: 60 }, (_, n) => ({ id: uuid('00f0', n), company_id: COMPANY, kind: 'company', name: `Customer ${n} Limited`, phone: `0803000${String(n).padStart(4, '0')}`, labels: [], version: 1 }))
  const documents = Array.from({ length: 240 }, (_, n) => ({
    id: uuid('00d0', n), company_id: COMPANY, type: ['invoice', 'quotation', 'waybill'][n % 3], status: 'issued', currency: 'NGN', total_minor: 5_000_000, version: 1,
    issued_reference: `${['INV', 'QUO', 'WAY'][n % 3]}-${String(n + 1).padStart(4, '0')}`, customer_id: customers[n % 60]?.id, created_at: '2026-12-01T00:00:00Z', issue_date: '2026-12-01',
    line_items: [{ id: 'a', description: `Pump part ${n}`, quantityMilli: 1_000, unitPriceMinor: 5_000_000, taxable: true }],
  }))
  return { companies: [{ id: COMPANY, name: 'Sola Ventures', locale_region: 'NG', locale_language: 'en', currency: 'NGN', phone: '0803 000 0000', bank_fields: { bank_name: 'First Bank', account_name: 'Sola Ventures', account_number: '0123456789' }, enabled_payment_methods: ['bank_transfer'], version: 1 }], customers, documents }
}

const standing = { ok: true, on: true, owner: true, spent: 0, limit: 10_000 }

describe.skipIf(!ENABLED)('a poor connection', () => {
  afterAll(() => console.log(found.join('\n')))
  const site = process.env['SITE_ACCOUNT'] ?? (ENABLED ? buildForAccount() : '')

  async function phone(context: BrowserContext): Promise<Page> {
    context.setDefaultTimeout(40_000)
    const page = await context.newPage()
    await (await context.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: CPU })
    return page
  }
  const late = async (context: BrowserContext): Promise<void> => {
    // The last one named answers first, and hands it on.
    for (const path of ['https://records.example/**', '**/api/**'])
      await context.route(path, async (route) => {
        await new Promise((done) => setTimeout(done, route.request().method() === 'OPTIONS' ? 0 : SLOW_3G.latency))
        await route.fallback()
      })
  }
  const painted = (page: Page): Promise<number> => page.evaluate(() => performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? Infinity)
  const sum = (served: ReadonlyMap<string, number>): number => [...served.values()].reduce((total, size) => total + size, 0) / 1_000

  /** Everything that follows Home is here: nothing more has come for a while. */
  const quiet = async (served: ReadonlyMap<string, number>): Promise<void> => {
    for (let [before, still] = [-1, 0]; still < 4; await new Promise((done) => setTimeout(done, 1_000))) {
      const now = sum(served)
      still = now === before ? still + 1 : 0
      before = now
    }
  }

  it('opens for somebody who was never here', async () => {
    const slow = await serveSite({ pack: true, line: SLOW_3G, site })
    const mine = browserProfile()
    const context = await mine.start()
    await recordsServer(context, {}, {}, (path) => (path === 'settings' ? { body: { external: { email: true } } } : undefined))
    await late(context)
    const page = await phone(context)
    const from = Date.now()
    await page.goto(slow.origin, { waitUntil: 'commit' })
    await page.getByRole('button').first().waitFor()
    const usable = note('never here: usable', Date.now() - from)
    const seen = note('never here: something on the screen', await painted(page))
    const size = sum(slow.served)
    found.push(`never here: ${Math.round(size)} kB before it is usable`)
    if (REPORT) for (const [path, bytes] of [...slow.served].sort((a, b) => b[1] - a[1]).slice(0, 12)) found.push(`    ${path} ${Math.round(bytes / 1_000)} kB`)
    await context.close()
    mine.forget()
    await slow.stop()
    if (REPORT) return
    expect(seen, 'nothing on the screen').toBeLessThan(3_000)
    expect(size, 'too much before it is usable').toBeLessThan(500)
    expect(usable).toBeLessThan(15_000)
  }, 120_000)

  it('opens, moves about and comes back, signed in with a year of records', async () => {
    const slow = await serveSite({ pack: true, line: SLOW_3G, site })
    const mine = browserProfile()
    const context = await mine.start()
    await signedIn(context, year(), {})
    await workerAnswers(context, '/api/assistant', () => standing)
    await workerAnswers(context, '/api/read', () => standing)
    await late(context)
    const page = await phone(context)
    const heading = (name: RegExp) => page.locator('main, h1, h2').filter({ hasText: name }).first()
    let from = Date.now()
    await page.goto(slow.origin, { waitUntil: 'commit' })
    await page.getByRole('searchbox').waitFor()
    const usable = note('first visit: Home usable', Date.now() - from)
    const size = sum(slow.served)
    found.push(`first visit: ${Math.round(size)} kB before Home is usable`)
    await page.getByText('Customer 0 Limited').or(page.getByText(/₦\d/)).first().waitFor()
    note('first visit: the figures are in', Date.now() - from)
    const seen = note('first visit: something on the screen', await painted(page))

    const screens = [
      ['Customers', '/customers', /Customer 1\d? Limited/],
      ['Requests', '/requests', /Requests/],
      ['Settings', '/settings', /Settings/],
      ['invoices', '/list/invoice', /INV-0/],
      ['Analytics', '/analytics', /./],
      ['the assistant', '/assistant', /./],
      ['a document', `/doc/${uuid('00d0', 0)}`, /INV-0001/],
    ] as const
    // At once, with whatever has come so far, and then with everything here.
    const go = async (path: string, words: RegExp): Promise<{ readonly shape: number; readonly whole: number }> => {
      const since = Date.now()
      await page.evaluate((to) => {
        history.pushState({ key: 'x', idx: 1 }, '', to)
        dispatchEvent(new PopStateEvent('popstate', { state: { key: 'x', idx: 1 } }))
      }, path)
      await page.locator('main, h1, [role="status"], [aria-busy]').first().waitFor()
      const shape = Date.now() - since
      if (words.source === '.') await page.locator('h1, h2').first().waitFor()
      else await heading(words).waitFor()
      return { shape, whole: Date.now() - since }
    }
    const [, early] = screens
    note(`first visit: straight to ${early[0]}`, (await go(early[1], early[2])).whole)
    await quiet(slow.served)
    found.push(`first visit: ${Math.round(sum(slow.served))} kB once it is quiet`)
    const slowest: number[] = []
    for (const [name, path, words] of screens) {
      await go('/', /./)
      const { shape, whole } = await go(path, words)
      found.push(`${name.padEnd(52)} ${shape} ms, whole ${whole} ms`)
      slowest.push(whole)
    }

    // Saving: what a person waits for between the tap and the next thing on the screen.
    const button = (name: string | RegExp) => page.getByRole('button', { name })
    const saving: number[] = []
    const timed = async (what: string, act: () => Promise<unknown>, until: () => Promise<unknown>): Promise<void> => {
      const since = Date.now()
      await act()
      await until()
      saving.push(note(what, Date.now() - since))
    }
    await go('/customers', /Customer 1/)
    await button('Add a customer').click()
    await page.getByLabel('Name', { exact: true }).fill('Bola Ventures')
    await timed('saving a new customer', () => button('Save').click(), () => page.waitForURL(/customers\/.+/))
    await timed('starting a new invoice', () => go('/new/invoice', /./), () => button(/Choose who/).waitFor())

    // Come back tomorrow: a new page, and what was kept.
    await page.close()
    const again = await phone(context)
    from = Date.now()
    await again.goto(slow.origin, { waitUntil: 'commit' })
    await again.getByRole('searchbox').waitFor()
    const back = note('back again: Home usable', Date.now() - from)
    await again.getByText(/₦\d/).first().waitFor()
    note('back again: the figures are in', Date.now() - from)
    note('back again: something on the screen', await painted(again))
    await context.close()
    mine.forget()
    await slow.stop()
    if (REPORT) return
    expect(seen).toBeLessThan(3_000)
    expect(size).toBeLessThan(500)
    expect(usable).toBeLessThan(15_000)
    expect(Math.max(...slowest), found.join('\n')).toBeLessThan(1_000)
    expect(Math.max(...saving), found.join('\n')).toBeLessThan(1_000)
    expect(back).toBeLessThan(2_000)
  }, 240_000)

  it('makes a bill, takes the money and gives the PDF', async () => {
    const slow = await serveSite({ pack: true, line: SLOW_3G, site })
    const mine = browserProfile()
    const context = await mine.start()
    await signedIn(context, year(), {})
    await workerAnswers(context, '/api/assistant', () => standing)
    await late(context)
    const page = await phone(context)
    context.setDefaultTimeout(25_000)
    const button = (name: string | RegExp) => page.getByRole('button', { name })
    await page.goto(slow.origin, { waitUntil: 'commit' })
    await page.getByRole('searchbox').waitFor()
    await quiet(slow.served)
    const step = async (what: string, act: () => Promise<unknown>, until: () => Promise<unknown>): Promise<number> => {
      const since = Date.now()
      await act()
      await until()
      return note(what, Date.now() - since)
    }
    await page.evaluate(() => {
      history.pushState({ key: 'x', idx: 1 }, '', '/new/invoice')
      dispatchEvent(new PopStateEvent('popstate', { state: { key: 'x', idx: 1 } }))
    })
    await button(/Choose who/).waitFor()
    await button(/Choose who/).click()
    const typed = [await step('choosing the customer', () => page.getByText('Customer 0 Limited').first().click(), () => button('Items').first().waitFor())]
    await button('Items').first().click()
    await page.getByLabel('Description').fill('Bags of cement')
    await page.getByLabel('Qty').fill('10')
    await page.getByLabel('Unit price').fill('4000')
    typed.push(await step('adding an item', () => button('Add').first().click(), () => page.getByText('Bags of cement').first().waitFor()))
    typed.push(await step('looking it over', () => button('Review').first().click(), () => button(/^Save /).waitFor()))
    // As long as anybody looks at it before they save it, which is when the draft goes.
    await page.waitForTimeout(6_000)
    await step('issuing it (final, so the account answers first)', () => button(/^Save /).click(), () => page.waitForURL(/\/doc\//))
    await step('the payment sheet', () => button('Record a payment').click(), () => button('Record it').waitFor())
    await step('recording the payment (money, so the same)', () => button('Record it').click(), () => page.getByText('Payment saved').waitFor())
    note('and its receipt behind it', await (async () => {
      const since = Date.now()
      await page.locator('[data-settlement] button').first().waitFor()
      return Date.now() - since
    })())
    await context.close()
    mine.forget()
    await slow.stop()
    if (!REPORT) expect(Math.max(...typed), found.join('\n')).toBeLessThan(1_000)
  }, 240_000)
})
