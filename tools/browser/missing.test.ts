/**
 * A DATABASE WITHOUT ONE OF ITS TABLES, as the owner met it: "Could not find
 * the table 'public.requests' in the schema cache", and no app at all.
 *
 * Nobody writes the list of tables down here. The app is opened once whole, and
 * whatever it asked the server for is then taken away, one at a time.
 */
import type { BrowserContext, Page } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { type Absent, COMPANY, type Tables, buildForAccount, signedIn } from './account'
import { serveSite } from './site'
import { ENABLED, browserProfile } from './walk'

const SHOTS = process.env['KEEP_SHOTS']
const WHO = 'c0000000-0000-4000-8000-00000000f001'
const tables: Tables = {
  companies: [{ id: COMPANY, name: 'Ada Stores', locale_region: 'NG', locale_language: 'en', currency: 'NGN', version: 1 }],
  customers: [{ id: WHO, company_id: COMPANY, kind: 'company', name: 'Okoro & Sons', labels: [], version: 1 }],
  documents: (['quotation', 'invoice', 'waybill'] as const).map((type, at) => ({
    id: `c0000000-0000-4000-8000-00000000d00${at}`, company_id: COMPANY, type, status: 'issued', currency: 'NGN', total_minor: 500_000, version: 1,
    created_at: '2026-02-01T00:00:00Z', issue_date: '2026-02-01', customer_id: WHO, issued_reference: `${type.slice(0, 3).toUpperCase()}-0001`,
    line_items: [{ id: 'a', description: 'Bags of cement', quantityMilli: 1000, unitPriceMinor: 500_000, taxable: false }],
  })),
  requests: [{ id: 'c0000000-0000-4000-8000-00000000e001', company_id: COMPANY, number: 'REQ-0001', received_at: '2026-02-01', changed_at: '2026-02-01T00:00:00Z', line_items: [], pages: [], version: 1 }],
}
/** What each main screen shows, and the tables it is made of. */
const SCREENS = [
  ['/list/quotation', 'QUO-0001', 'documents'],
  ['/list/invoice', 'INV-0001', 'documents'],
  ['/list/waybill', 'WAY-0001', 'documents'],
  ['/customers', 'Okoro & Sons', 'customers'],
  ['/requests', 'REQ-0001', 'requests'],
  ['/jobs', 'REQ-0001', 'requests documents'],
  ['/settings', 'Your account', null],
  ['/settings/bin', 'Nothing in the Bin', 'bin'],
  ['/settings/activity', 'Nothing yet', 'activity'],
] as const

describe.skipIf(!ENABLED)('a database without one of its tables', () => {
  const profile = browserProfile()
  const absent: Absent = { table: null, asked: new Set() }
  let context: BrowserContext
  let origin = ''
  let stop: () => Promise<void>

  beforeAll(async () => {
    const site = await serveSite({ site: buildForAccount() })
    origin = site.origin
    stop = site.stop
    context = await profile.start()
    await signedIn(context, tables, {}, absent)
  }, 90_000)
  afterAll(async () => {
    await context?.close()
    profile.forget()
    await stop?.()
  })

  const walk = async (table: string | null): Promise<string[]> => {
    absent.table = table
    const wrong: string[] = []
    const look = async (page: Page, at: string, text: string): Promise<void> => {
      await page.goto(`${origin}${at}`)
      await page.getByText(text).first().waitFor({ timeout: 8_000 }).catch(() => void wrong.push(`${at} without ${table}: no "${text}"`))
    }
    const page = await context.newPage()
    page.on('pageerror', (error) => wrong.push(`without ${table}: ${error.message}`))
    await look(page, '/', 'Requests')
    if (table === 'requests' && SHOTS !== undefined) await page.screenshot({ path: `${SHOTS}/missing-home.png`, fullPage: true })
    for (const [at, shows, list] of SCREENS) await look(page, at, table !== null && (list?.split(' ') ?? []).includes(table) ? 'Not available right now' : shows)
    await page.close()
    return wrong
  }

  it('is whole to begin with', async () => {
    expect(await walk(null)).toEqual([])
    for (const table of ['companies', 'customers', 'documents', 'payments', 'requests']) expect([...absent.asked]).toContain(table)
  }, 60_000)

  it('loses that part and no other, whichever it is', async () => {
    const wrong: string[] = []
    const left = [...absent.asked]
    // Read by one page at a time: which table is gone is the whole context's.
    // The first is enough: each screen that never comes is eight seconds.
    for (const table of left) if (wrong.length === 0) wrong.push(...(await walk(table)))
    expect(wrong).toEqual([])
  }, 240_000)
})
