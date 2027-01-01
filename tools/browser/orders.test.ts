// @vitest-environment node
/**
 * A PURCHASE ORDER DROPPED IN, on the finished site: matched to its request by
 * itself, kept small, and still there to be read and saved (owner, 29 Dec 2026).
 */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { PDFDocument, PDFRef, StandardFonts } from 'pdf-lib'
import { type Browser, type Page, chromium } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { launchOptions } from '../sweeps/serve'
import { cameraPhoto } from './photo'
import { serveSite } from './site'
import { ENABLED, openPage, setUp } from './walk'

const KB = 1_000
const PRIVATE = join(process.cwd(), 'tools/browser/fixtures/private')

describe.skipIf(!ENABLED)('a purchase order', () => {
  let site: Awaited<ReturnType<typeof serveSite>>
  let browser: Browser
  let page: Page
  let complaints: string[]
  beforeAll(async () => {
    site = await serveSite()
    browser = await chromium.launch(launchOptions())
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block' })
    context.setDefaultTimeout(30_000)
    ;({ page, complaints } = await openPage(context, site.origin))
    await setUp(page)
  }, 60_000)
  afterAll(async () => {
    await browser.close()
    await site.stop()
  })

  const text = async (lines: readonly string[], photo?: Buffer): Promise<Buffer> => {
    const file = await PDFDocument.create()
    const sheet = file.addPage([595, 842])
    const font = await file.embedFont(StandardFonts.Helvetica)
    lines.forEach((words, at) => sheet.drawText(words, { x: 60, y: 780 - at * 24, size: 13, font }))
    if (photo !== undefined) sheet.drawImage(await file.embedJpg(photo), { x: 60, y: 60, width: 460, height: 345 })
    return Buffer.from(await file.save())
  }
  const scan = async (photo: Buffer): Promise<Buffer> => {
    const file = await PDFDocument.create()
    const sheet = file.addPage([842, 595])
    sheet.drawImage(await file.embedJpg(photo), { x: 0, y: 0, width: 842, height: 595 })
    await file.flush()
    // As one that was signed or stamped afterwards: its first part is in it twice, and the second is meant.
    const { context } = file
    const old = context.trailerInfo.Root as PDFRef
    const root = PDFRef.of(old.objectNumber, old.generationNumber + 1)
    context.assign(root, file.catalog)
    context.trailerInfo.Root = root
    return Buffer.from(await file.save({ useObjectStreams: false }))
  }
  async function drop(tab: 'requests' | 'po', name: string, mimeType: string, buffer: Buffer): Promise<void> {
    await page.goto(`${site.origin}/requests${tab === 'po' ? '?tab=po' : ''}`)
    await page.getByRole('button', { name: tab === 'po' ? '+ New PO' : '+ New request' }).click()
    await page.getByLabel('Add a PDF or file').setInputFiles({ name, mimeType, buffer })
    await page.waitForURL(/requests\/./, { timeout: 60_000 })
    await page.getByRole('button', { name: /^Page 1 of this/ }).waitFor()
    await page.getByRole('progressbar').first().waitFor({ state: 'detached', timeout: 60_000 })
  }
  /** What somebody gets when they ask for the file back. */
  async function savedAgain(name: string): Promise<Buffer> {
    const coming = page.waitForEvent('download')
    await page.getByRole('button', { name: `Save ${name}` }).click()
    return readFileSync(await (await coming).path())
  }
  /** Every part of it is there once, or a strict reader says it is damaged. */
  const sound = (file: Buffer): void => {
    const parts = [...file.toString('latin1').matchAll(/(?:^|[\r\n])(\d+) \d+ obj\b/g)].map(([, number]) => number)
    expect(parts.length).toBeGreaterThan(3)
    expect(new Set(parts).size).toBe(parts.length)
  }
  /** The kept picture, as it is opened full screen: its weight and its size. */
  async function kept(): Promise<{ bytes: number; width: number; height: number }> {
    await page.getByRole('button', { name: /^Page 1 of this/ }).click()
    const image = page.getByRole('dialog').locator('img').first()
    await expect.poll(() => image.evaluate((one: HTMLImageElement) => (one.src.startsWith('data:') && one.naturalWidth > 400 ? 1 : 0)), { timeout: 20_000 }).toBe(1)
    const seen = await image.evaluate((one: HTMLImageElement) => ({ bytes: (one.src.length * 3) / 4, width: one.naturalWidth, height: one.naturalHeight }))
    await page.keyboard.press('Escape')
    return seen
  }
  const shot = async (name: string): Promise<void> => {
    if (process.env.KEEP_SHOTS !== undefined) await page.screenshot({ path: join(process.env.KEEP_SHOTS, `${name}.png`) })
  }

  it('finds its request by the number on it, and both say so', async () => {
    await drop('requests', 'rfq.pdf', 'application/pdf', await text(['Request for quotation', 'RFQ No: 0080743', '1. 32A66-10101 Hydraulic hose 12 pcs']))
    await page.getByRole('button', { name: 'Yes, that is it' }).click()
    await page.getByRole('heading', { name: 'RFQ 0080743' }).waitFor()
    await drop('po', 'order.pdf', 'application/pdf', await text(['PURCHASE ORDER', 'PO No: 4500012345', 'Your ref: RFQ 0080743', '1. 32A66-10101 Hydraulic hose 12 pcs']))
    await page.getByRole('heading', { name: 'PO 4500012345' }).waitFor()
    await page.getByRole('button', { name: /^For RFQ 0080743/ }).waitFor()
    await shot('po-detail')
    await page.goto(`${site.origin}/requests?tab=po`)
    await page.getByText('For RFQ 0080743').waitFor()
    await shot('po-list')
    await page.getByRole('tab', { name: 'Requests' }).click()
    await page.getByText('PO received').waitFor()
    await shot('requests-list')
    await page.getByRole('button', { name: /^RFQ 0080743/ }).click()
    await page.getByRole('button', { name: /^PO received: PO 4500012345/ }).waitFor()
    await shot('request-detail')
  }, 100_000)

  it('is waited for until it is billed: on Home, on the menu, and one tap from its invoice', async () => {
    await page.goto(`${site.origin}/`)
    await page.getByRole('region', { name: 'Needs attention' }).getByRole('button', { name: /^Invoices to make 1/ }).waitFor()
    expect(Number(await page.locator('[data-jobs-count]').first().textContent()), 'one order is one job').toBe(1)
    await shot('jobs-home')
    await page.getByRole('button', { name: /^Invoices to make 1/ }).click()
    await page.getByRole('region', { name: 'Invoices to make' }).waitFor()
    await shot('jobs-all')
    await page.getByRole('button', { name: 'Make invoice: PO 4500012345' }).click()
    await page.waitForURL(/\/edit\//)
    await shot('jobs-made')
    // Kept, and still the one: it says so after the page is opened afresh.
    await page.goto(`${site.origin}/requests?tab=po`)
    await page.getByRole('button', { name: /^PO 4500012345/ }).click()
    await page.getByRole('button', { name: 'Finish the invoice' }).waitFor()
    await shot('jobs-order')
  }, 60_000)

  it('scanned, is kept at a fraction of what came, and is still read and saved', async () => {
    const photo = Buffer.from(await cameraPhoto(page), 'base64')
    const came = await scan(photo)
    expect(came.length).toBeGreaterThan(1_500 * KB)
    await drop('po', 'scan.pdf', 'application/pdf', came)
    const small = await savedAgain('scan.pdf')
    sound(small)
    const seen = await kept()
    console.info(`scan: came ${came.length}, file kept ${small.length}, picture kept ${seen.bytes}`)
    expect(small.length).toBeLessThan(came.length / 4)
    expect(small.subarray(0, 5).toString()).toBe('%PDF-')
    expect((await PDFDocument.load(small)).getPageCount()).toBe(1)
    expect(seen.bytes).toBeLessThan(260 * KB)
    expect(Math.max(seen.width, seen.height)).toBeGreaterThan(1_500)
    // Read off the clear one, before it was made small: still found.
    await page.goto(`${site.origin}/requests?tab=po`)
    await page.getByRole('searchbox').fill('80600')
    await expect.poll(() => page.getByRole('button', { name: /^Pages of/ }).count(), { timeout: 40_000 }).toBe(1)
    expect(complaints).toEqual([])
  }, 110_000)

  it('with words of its own keeps every one, and only its photographs shrink', async () => {
    const photo = Buffer.from(await cameraPhoto(page), 'base64')
    const came = await text(['PURCHASE ORDER', 'PO No: 778899', 'Hydraulic hose'], photo)
    await drop('po', 'both.pdf', 'application/pdf', came)
    const small = await savedAgain('both.pdf')
    expect(small.length).toBeLessThan(came.length / 4)
    await page.getByRole('heading', { name: 'PO 778899' }).waitFor()
  }, 100_000)

  it('photographed, or sent as any other file, is kept small too', async () => {
    await drop('po', 'photo.jpg', 'image/jpeg', Buffer.from(await cameraPhoto(page, 4000, 3000, ['PO No: 662277', '45 bags of cement', 'Deliver to Ikorodu']), 'base64'))
    const seen = await kept()
    expect(seen.bytes).toBeLessThan(260 * KB)
    expect(Math.max(seen.width, seen.height)).toBe(2_000)
    const letter = Buffer.from('PO No: 661234\n' + '20 bags of cement\n'.repeat(4_000))
    await drop('po', 'order.txt', 'text/plain', letter)
    expect((await savedAgain('order.txt')).equals(letter)).toBe(true)
  }, 110_000)

  it.each(['quote-scan.pdf', 'waybill.pdf'])('a real one, %s, comes back whole', async (name) => {
    if (!existsSync(join(PRIVATE, name))) return
    const came = readFileSync(join(PRIVATE, name))
    await drop('po', name, 'application/pdf', came)
    const small = await savedAgain(name)
    if (small.length < came.length) sound(small)
    expect(small.length).toBeLessThan((name === 'waybill.pdf' ? 1.01 : 0.5) * came.length)
    if (process.env.KEEP_SHOTS !== undefined) (await import('node:fs')).writeFileSync(join(process.env.KEEP_SHOTS, `small-${name}`), small)
    console.info(`${name}: came ${came.length}, kept ${small.length}, picture ${(await kept()).bytes}`)
    expect(small.length).toBeLessThanOrEqual(came.length)
    expect((await PDFDocument.load(small)).getPageCount()).toBe((await PDFDocument.load(came)).getPageCount())
  }, 100_000)
})
