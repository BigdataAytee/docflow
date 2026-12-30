// @vitest-environment node
/** A purchase order asked for in the chat is its own pages, and its part's price is looked up there (owner, 29 Dec 2026). */
import { readFileSync } from 'node:fs'

import type { BrowserContext, Page } from 'playwright'
import { PDFDocument, StandardFonts } from 'pdf-lib'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { COMPANY, buildForAccount, signedIn, workerAnswers } from './account'
import { serveSite } from './site'
import { ENABLED, browserProfile, openPage } from './walk'

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }
const PART = '77A10-20301'

describe.skipIf(!ENABLED)('the assistant, on a purchase order', () => {
  const profile = browserProfile()
  let context: BrowserContext
  let page: Page
  let complaints: string[]
  let stop: () => Promise<void>
  let origin: string
  let order: Buffer
  const searched: string[] = []
  let questions = 0
  const script: ((id: string) => object[])[] = [
    () => [{ type: 'tool_use', id: 'a', name: 'create_document', input: { type: 'invoice', buyer_reference: 'PO 4500012345', new_customer: { name: 'Kano Feeds Ltd' }, lines: [{ part_number: PART, description: 'Transmission control valve', quantity: 1, unit_price: '3000000.00' }] } }],
    () => [{ type: 'text', text: 'It comes to the same as the order.' }],
    () => [{ type: 'tool_use', id: 'b', name: 'search_prices', input: { parts: [{ part_number: PART, description: 'Forklift transmission control valve' }] } }],
    () => [{ type: 'text', text: 'The lowest is at cheap.example. Check that it is the same valve.' }],
  ]
  beforeAll(async () => {
    const site = await serveSite({ site: buildForAccount() })
    ;({ origin, stop } = site)
    context = await profile.start()
    context.setDefaultTimeout(20_000)
    await signedIn(context, { companies: [{ id: COMPANY, name: 'Sola Ventures', locale_region: 'NG', locale_language: 'en', currency: 'NGN', address: '12 Creek Road', phone: '0803 000 0000' }] }, {})
    await workerAnswers(context, '/api/assistant', (_body, method) => {
      if (method === 'GET') return { ok: true, on: true, owner: true, spent: 0, limit: 10_000, told: '' }
      questions += 1
      const content = (script.shift() ?? (() => [{ type: 'text', text: 'Done.' }]))('')
      return { ok: true, content, more: content.some((block) => (block as { type: string }).type === 'tool_use'), spent: 0, limit: 10_000 }
    })
    await context.route('https://open.er-api.com/**', (route) => route.fulfill({ headers: CORS, json: { time_last_update_unix: 1_798_502_551, rates: { USD: 1, NGN: 1400, BRL: 5.6 } } }))
    await context.route('https://api.tavily.com/**', (route) => {
      if (route.request().method() === 'POST') searched.push(route.request().postData() ?? '')
      return route.fulfill({
        headers: CORS,
        json: { results: [
          { url: 'https://dear.example/valve', title: `Transmission control valve ${PART}`, content: 'TOTAL PRICE $423.80 Add To Cart' },
          { url: 'https://cheap.example/valve', title: `Control valve assy ${PART}, new`, content: 'R$582.04-1,920.72\nMinimum order quantity: 1 set' },
          { url: 'https://quiet.example/valve', title: `Valve ${PART}`, content: 'Ask us for a quotation' },
        ] },
      })
    })
    ;({ page, complaints } = await openPage(context, origin))
    const file = await PDFDocument.create()
    const [sheet, font] = [file.addPage([595, 842]), await file.embedFont(StandardFonts.Helvetica)]
    for (const [at, words] of ['PURCHASE ORDER', 'Kano Feeds Ltd, 4 Mill Road, Kano', 'PO No: 4500012345'].entries()) sheet.drawText(words, { x: 60, y: 760 - at * 30, size: 16, font })
    // As a printed order has it: a table in columns, and the sums under it.
    for (const [at, row] of [['1', `${PART} Transmission control valve`, '1', '3,000,000.00', '3,000,000.00'], ['', 'Subtotal', '', '', '3,000,000.00'], ['', 'VAT', '', '', '225,000.00'], ['', 'WHT', '', '', '-60,000.00'], ['', 'MISC CHARGES', '', '', '0.00'], ['', 'GRAND TOTAL: NGN', '', '', '3,165,000.00']].entries())
      for (const [column, words] of row.entries()) if (words !== '') sheet.drawText(words, { x: [60, 80, 330, 370, 470][column] ?? 0, y: 600 - at * 24, size: 11, font })
    order = Buffer.from(await file.save())
    await page.goto(`${origin}/requests?tab=po`)
    await page.getByRole('button', { name: '+ New PO' }).click()
    await page.getByLabel('Add a PDF or file').setInputFiles({ name: 'order.pdf', mimeType: 'application/pdf', buffer: order })
    await page.waitForURL(/requests\/./)
    await page.getByRole('button', { name: /^Page 1 of this/ }).waitFor()
    await page.getByRole('progressbar').first().waitFor({ state: 'detached' })
    // Until its picture is drawn and kept, which is behind its words. Left before that, the time below was
    // the drawing of it and not the showing: 1,000 ms on some machines and 180 on others, for the same app.
    await page.waitForFunction(() => [...document.querySelectorAll('main img')].some((img) => (img as HTMLImageElement).naturalWidth > 1000))
    await page.goto(`${origin}/assistant`)
  }, 110_000)
  afterAll(async () => {
    await context.close()
    await stop()
    profile.forget()
  })
  const shot = async (name: string): Promise<void> => void (process.env['KEEP_SHOTS'] === undefined || (await page.screenshot({ path: `${process.env['KEEP_SHOTS']}/${name}.png` })))
  const say = async (text: string): Promise<void> => {
    await page.getByRole('textbox', { name: 'Ask anything' }).fill(text)
    await page.getByRole('button', { name: 'Send' }).click()
  }

  it('puts the order itself on the screen, and gives its PDF back as it came', async () => {
    // On this device already: from the tap to the page, with nobody asked (owner, 29 Dec 2026: "make it fast").
    await page.getByRole('textbox', { name: 'Ask anything' }).fill('can you show me the recent po')
    const took = await page.evaluate(`new Promise((done) => {
      const from = performance.now()
      const seen = []
      // Not that there is a picture, but that there are words on it to read.
      const inked = (img) => {
        const sheet = Object.assign(document.createElement('canvas'), { width: 200, height: 280 })
        const pen = sheet.getContext('2d')
        pen.drawImage(img, 0, 0, 200, 280)
        return pen.getImageData(0, 0, 200, 280).data.some((value, at) => at % 4 === 0 && value < 200)
      }
      const look = () => {
        const img = document.querySelector('[role=log] img')
        const log = document.querySelector('[role=log]')?.textContent ?? ''
        const now = img === null ? 'none ' + (log.includes('recent po') ? 'said ' : '') + (log.includes('Purchase order') ? 'card' : '') : img.complete && img.naturalWidth > 0 ? img.naturalWidth + (inked(img) ? ' ink' : ' blank') : 'loading'
        if (seen.at(-1)?.[1] !== now) seen.push([Math.round(performance.now() - from), now])
        if (/^\\d{4}.* ink/.test(now) || performance.now() - from > 8000) return done(seen)
        requestAnimationFrame(look)
      }
      document.querySelector('button[type=submit]').click()
      look()
    })`)
    console.log('From Send to the order on the screen:', JSON.stringify(took))
    await shot('chat-order-at-once')
    expect((took as [number, string][]).at(-1)?.[0]).toBeLessThan(500)
    expect(questions).toBe(0)
    const picture = page.getByRole('button', { name: /4500012345: / }).locator('img')
    // The page as it was drawn, and not the small copy that stands in for it.
    await expect.poll(() => picture.evaluate((one: HTMLImageElement) => one.naturalWidth)).toBeGreaterThan(900)
    await shot('chat-order')
    const coming = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Download PDF' }).click()
    const saved = await coming
    expect(saved.suggestedFilename()).toBe('order.pdf')
    expect(readFileSync(await saved.path()).subarray(0, 5).toString()).toBe('%PDF-')
  })

  it('bills what the order comes to, with its VAT, its withholding tax and its address', async () => {
    await say('now generate the invoice for it')
    await page.getByText('It comes to the same as the order.').waitFor()
    const card = page.locator('[data-card]').last()
    await card.getByText('The same total as the purchase order').waitFor()
    const sheet = await card.locator('article').first().innerText()
    for (const each of ['3,000,000.00', '225,000.00', '60,000.00', '3,165,000.00', '4 Mill Road, Kano', '4500012345']) expect(sheet).toContain(each)
    await card.scrollIntoViewIfNeeded()
    await shot('chat-bill')
    // And in the editor: what is withheld is there, and 7.5 can be typed.
    for (const [label, value] of [['VAT %', '7.5'], ['Withholding tax %', '2']] as const) expect(await card.getByRole('textbox', { name: label }).inputValue()).toBe(value)
    await card.getByRole('textbox', { name: 'Withholding tax %' }).scrollIntoViewIfNeeded()
    await shot('chat-bill-rates')
    const vat = card.getByRole('textbox', { name: 'VAT %' })
    await vat.fill('')
    await vat.pressSequentially('7.5')
    expect(await vat.inputValue()).toBe('7.5')
    await card.getByText('The same total as the purchase order').waitFor()
  })

  it('looks the price up online without sending anybody anywhere else', async () => {
    await say('search the requested for the following online let me see the prices')
    await page.getByText('Check that it is the same valve.').waitFor()
    const rows = await page.getByRole('region', { name: `Prices online for ${PART}` }).getByRole('listitem').allInnerTexts()
    expect(rows.map((row) => /₦[\d,.]+|Price not shown/.exec(row)?.[0])).toEqual(['₦145,510.00', '₦593,320.00', 'Price not shown'])
    await shot('chat-prices')
    expect(searched).toHaveLength(1)
    expect(searched.join()).not.toMatch(/kano/i)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
    expect(complaints).toEqual([])
  })
})
