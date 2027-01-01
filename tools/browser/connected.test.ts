/**
 * EVERY PLACE THAT SHOWS A RECORD, after that record changes.
 *
 * The finished site, real storage, one person. Each check changes one thing
 * and reads it back on every screen that shows it, then once more after the
 * browser has been closed: a link that breaks on one screen breaks here.
 */
import { copyFileSync, readFileSync, statSync } from 'node:fs'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { BrowserContext, Page } from 'playwright'

import { serveSite } from './site'
import { ENABLED, browserProfile, openPage, pdfText, setUp } from './walk'

describe.skipIf(!ENABLED)('records and everywhere they show', () => {
  const profile = browserProfile()
  let context: BrowserContext
  let page: Page
  let origin: string
  let stop: () => Promise<void>
  let complaints: string[]

  const button = (name: string | RegExp) => page.getByRole('button', { name })
  const text = async (path: string): Promise<string> => {
    await page.goto(origin + path)
    await page.locator('main, nav').first().waitFor()
    // Until it has stopped changing: a slow machine draws in more steps.
    let seen = ''
    for (let tries = 0; tries < 20; tries += 1) {
      await page.waitForTimeout(500)
      const now = await page.locator('body').innerText()
      if (now !== '' && now === seen) break
      seen = now
    }
    return seen
  }

  beforeAll(async () => {
    const site = await serveSite()
    origin = site.origin
    stop = site.stop
    context = await profile.start()
    ;({ page, complaints } = await openPage(context, origin))
    await setUp(page)
    await page.goto(`${origin}/customers`)
    await button(/Add your first/).click()
    await page.getByLabel(/name/i).first().fill('Okoro & Sons')
    await button(/^Save/).click()
    await page.waitForURL(/customers\/.+/)
  }, 60_000)

  afterAll(async () => {
    await context.close()
    await stop()
    profile.forget()
  })

  /** Filled as fast as a phone's autofill: the account number used to go. */
  it('keeps every bank box, however fast they are filled', async () => {
    await page.goto(`${origin}/settings/payment`)
    await button(/Bank transfer/).click()
    await page.getByLabel(/^Bank$/).fill('GTBank')
    await page.getByLabel(/Account number/).fill('0123456789')
    await page.getByLabel(/Account name/).fill('Sola Ventures')
    await button('Save and close').click()
    // It says On from the saved record, so from then on it must be there.
    await button(/Bank transfer.*On/).waitFor()
    await page.reload()
    await button(/Bank transfer.*On/).click()
    for (const [label, value] of [[/^Bank$/, 'GTBank'], [/Account number/, '0123456789'], [/Account name/, 'Sola Ventures']] as const) {
      expect(await page.getByLabel(label).inputValue()).toBe(value)
    }
  })

  it('shows one bill, and then what is left of it, the same everywhere', async () => {
    await page.goto(`${origin}/new/invoice`)
    await page.waitForURL(/edit/)
    const draft = page.url()
    await button(/Choose who/).click()
    await page.getByText('Okoro & Sons').first().click()
    await button('Items').first().click()
    await page.getByLabel('Description').fill('Bags of cement')
    await page.getByLabel('Qty').fill('10')
    await page.getByLabel('Unit price').fill('5000')
    await button('Add').first().click()
    // Nothing else pressed: a pause is all it takes to be saved.
    await page.waitForTimeout(1500)

    // A draft is worth its lines, in the list and in the search alike.
    expect(await text('/list/invoice')).toContain('₦50,000.00')
    await page.goto(origin)
    await page.getByRole('searchbox').fill('cement')
    await page.getByText('Draft · ₦50,000.00').waitFor()

    await page.goto(draft)
    await button('Review').first().click()
    await button(/^Save /).click()
    await page.waitForURL(/doc\//)
    const invoice = new URL(page.url()).pathname
    expect(await text(invoice)).toMatch(/GTBank[\s\S]*0123456789[\s\S]*Sola Ventures/)
    expect(await text('/')).toContain('₦50,000.00')

    await page.goto(origin + invoice)
    await button('Record a payment').click()
    await page.locator('input[inputmode=decimal]').last().fill('20000')
    await button('Record it').click()
    await page.getByText('Payment saved').waitFor()
    // Nobody leaves before its papers are made: the page would ask.
    await page.locator('[data-settlement] button').first().waitFor()

    const agree = async () => {
      expect(await text('/')).toContain('₦30,000.00')
      expect(await text('/customers')).toContain('Owes ₦30,000.00')
      const business = await text('/analytics')
      expect(business).toMatch(/Not due yet\s+₦30,000\.00/)
      expect(business).toMatch(/Bags of cement\s+₦50,000\.00/)
      expect(business).toMatch(/In\s+₦20,000\.00/)
    }
    await agree()
    await context.close()
    context = await profile.start()
    ;({ page, complaints } = await openPage(context, origin))
    await agree()
  }, 60_000)

  /** The file a customer opens. */
  it('makes a real PDF of what was on the screen', async () => {
    await page.goto(`${origin}/list/invoice`)
    await page.getByText('Balance billed').waitFor()
    await page.getByText('INV-0001').first().click()
    await button('Share PDF').click()
    const coming = page.waitForEvent('download')
    await button('Save the PDF').click()
    const file = await coming
    expect(file.suggestedFilename()).toMatch(/^INV-0001.*\.pdf$/)
    const path = (await file.path()) as string
    if (process.env['KEEP_PDF'] !== undefined) copyFileSync(path, process.env['KEEP_PDF'])
    const words = pdfText(path)
    for (const word of ['INV-0001', 'Okoro & Sons', '₦50,000.00', '0123456789']) expect(words).toContain(word)
    expect(statSync(path).size).toBeGreaterThan(40_000)
  })

  /** Undone, the debt is back and the papers it made are cancelled. */
  it('takes a mistaken payment back everywhere', async () => {
    await page.goto(`${origin}/list/invoice`)
    await page.getByText('Balance billed').waitFor()
    await page.getByText('INV-0001').first().click()
    await button('Cancel payment').click()
    const asked = page.getByRole('dialog')
    const type = (await asked.locator('input').last().getAttribute('aria-label')) ?? ''
    await asked.getByLabel(type).fill(/INV-\S+/.exec(type)?.[0] ?? '')
    await asked.getByLabel(/^Why/).fill('Typed twice')
    await asked.getByRole('button', { name: 'Cancel payment' }).click()
    await page.waitForTimeout(1500)
    expect(await text('/')).toMatch(/₦50,000\.00\s+Owed to you/)
    expect(await text('/customers')).toContain('Owes ₦50,000.00')
    expect(await text('/analytics')).not.toContain('₦20,000.00')
    expect(await text('/list/receipt')).toContain('Cancelled')
  })

  it('carries a changed name and phone to every page', async () => {
    await page.goto(`${origin}/customers`)
    await page.getByText('Okoro & Sons').first().click()
    await button('Edit').click()
    await page.getByLabel('Name').fill('Okoro Trading')
    await page.getByLabel('Phone').fill('0803 555 0142')
    await button('Save').click()
    expect(await page.getByRole('link', { name: 'Chat' }).getAttribute('href')).toBe('https://wa.me/2348035550142')
    expect(await text('/list/invoice')).toContain('Okoro Trading')
    await page.goto(origin)
    await page.getByRole('searchbox').fill('okoro tra')
    await page.getByText(/INV-0001/).first().waitFor()
  })

  it('changes a line in place, and a deleted draft is gone', async () => {
    await page.goto(`${origin}/new/quotation`)
    await page.waitForURL(/edit/)
    const draft = page.url()
    await button('Items').first().click()
    await page.getByLabel('Description').fill('Sharp sand')
    await page.getByLabel('Qty').fill('2')
    await page.getByLabel('Unit price').fill('7,500')
    await button('Add').first().click()
    await button('Change Sharp sand').click()
    expect(await page.getByLabel('Unit price').inputValue()).toBe('7500')
    await page.getByLabel('Unit price').fill('8000')
    await button('Save the change').click()
    await page.waitForTimeout(1500)
    await page.goto(draft)
    await button('Items').first().click()
    await page.getByText('₦16,000.00').first().waitFor()
    expect(await button('Change Sharp sand').count()).toBe(1)

    await page.goto(draft.replace('/edit/', '/doc/'))
    await button('More').click()
    await button('Delete draft').click()
    await page.getByRole('dialog').last().getByRole('button', { name: 'Delete draft' }).click()
    await page.waitForURL(/list\/quotation/)
    expect(await text('/list/quotation')).not.toContain('QUO-')
  })

  it('leaves nothing behind when a new one is opened and left', async () => {
    await page.goto(origin)
    await page.getByRole('searchbox').waitFor()
    await page.goto(`${origin}/new/quotation`)
    await page.waitForURL(/edit/)
    await button('Cancel').first().click()
    await page.waitForTimeout(800)
    expect(await text('/list/quotation')).not.toContain('QUO-')
  })

  it('changes and deletes an expense, and Kept follows', async () => {
    await page.goto(`${origin}/analytics`)
    await button('Add an expense').click()
    await page.getByLabel('Amount').fill('2,000')
    await page.getByLabel('What was it for?').fill('Diesel')
    await button('Add it').click()
    await button(/Diesel/).waitFor()
    expect(await text('/analytics')).toMatch(/Out\s+₦2,000\.00/)
    await button(/Diesel/).click()
    await page.getByLabel('Amount').fill('3000')
    await button('Save').click()
    await page.getByText('₦3,000.00').first().waitFor()
    expect(await text('/analytics')).toMatch(/Out\s+₦3,000\.00/)
    await button(/Diesel/).click()
    await button('Delete this expense').click()
    await page.getByRole('dialog').getByRole('button', { name: 'Delete this expense' }).click()
    await page.waitForTimeout(500)
    expect(await text('/analytics')).not.toContain('₦3,000.00')
  })

  /** The payment and its reversal are both kept: the ledger is never edited. */
  it('saves the whole backup as a file', async () => {
    await page.goto(`${origin}/settings/data`)
    const [download] = await Promise.all([page.waitForEvent('download'), button(/Back up all/).click()])
    expect(download.suggestedFilename()).toMatch(/^docflow-backup-.*\.json$/)
    const kept = JSON.parse(readFileSync(await download.path(), 'utf8')) as {
      meta: { counts: Record<string, number> }
      documents: unknown[]
    }
    expect(kept.meta.counts).toMatchObject({ customers: 1, documents: 3, payments: 2, requests: 0 })
    expect(kept.documents).toHaveLength(3)
    await page.getByText(`Backed up everything as ${download.suggestedFilename()}`).waitFor()
  })

  /**
   * ONE CHAIN, READ FROM EVERY LINK OF IT: the enquiry, the quotation that
   * answers it, and the invoice that quotation became. Then deleted at one
   * end, and the browser closed and opened, and read again.
   */
  it('names each document from the other end, and remembers it', async () => {
    await page.goto(`${origin}/settings/company`)
    await page.locator('input[type=file]').first().setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: DOT })
    await button('Replace').waitFor()

    await page.goto(`${origin}/requests`)
    await button(/New request/).click()
    await page.getByRole('dialog').locator('input[type=file]').first()
      .setInputFiles({ name: 'enquiry.png', mimeType: 'image/png', buffer: DOT })
    await page.getByRole('heading', { name: 'REQ-0001' }).waitFor()
    const request = new URL(page.url()).pathname
    // Nothing on it could be read, which it says; nobody is asked anything over that.
    await page.getByText(/There are no printed words on it/).waitFor({ timeout: 30_000 })
    await button('Create quotation').click()
    await page.waitForURL(/edit/)
    const quotation = new URL(page.url()).pathname.replace('/edit/', '/doc/')
    // A draft names its enquiry too, and the enquiry names the draft.
    await button('From REQ-0001').waitFor()
    expect(await text(request)).toContain('Answered by a draft quotation')

    await page.goto(origin + quotation.replace('/doc/', '/edit/'))
    await button('From REQ-0001').waitFor()
    await button(/Choose who/).click()
    await page.getByText('Okoro Trading').first().click()
    await button('Items').first().click()
    await page.getByLabel('Description').fill('Granite')
    await page.getByLabel('Unit price').fill('9000')
    await button('Add').first().click()
    await button('Review').first().click()
    await button(/^Save /).click()
    await page.waitForURL(/doc\//)
    expect(await text(request)).toMatch(/Answered by QUO-0001/)

    await page.goto(origin + quotation)
    // The logo reaches the page, and so the PDF, which is drawn from it.
    await page.locator('.a4-sheet img').first().waitFor({ state: 'attached' })
    await button('More').click()
    await button('Convert to…').click()
    await button('Turn into Invoice').click()
    await page.waitForURL((url) => url.pathname !== quotation)
    const invoice = new URL(page.url()).pathname.replace('/edit/', '/doc/')
    expect(await text(invoice)).toContain('Everything on this job')
    await button(/QUO-0001/).waitFor()
    await page.goto(origin + quotation)
    await button(/^Invoice /).click()
    await page.waitForURL(origin + invoice)

    await context.close()
    context = await profile.start()
    ;({ page } = await openPage(context, origin))
    expect(await text(quotation)).toMatch(/Request REQ-0001/)
    expect(await text(quotation)).toMatch(/Everything on this job/)
    await button(/^Invoice /).waitFor()
    expect(await text('/requests')).toContain('REQ-0001')

    await page.goto(origin + request)
    await button('Actions').click()
    await button('Delete this request').click()
    const sure = page.getByRole('dialog').getByRole('button', { name: /Delete/ })
    if (await sure.isVisible()) await sure.last().click()
    await page.waitForTimeout(800)
    expect(await text('/requests')).not.toContain('REQ-0001')
    expect(await text(quotation)).not.toContain('REQ-0001')
    expect(await text(quotation)).toMatch(/QUO-0001/)
  }, 60_000)

  it('makes a PDF of the statement, every row of it', async () => {
    await page.goto(`${origin}/customers`)
    await page.getByText('Okoro Trading').first().click()
    await button(/Statement/).first().click()
    await button('Share the statement').click()
    const coming = page.waitForEvent('download')
    await button('Save the PDF').click()
    const words = pdfText((await (await coming).path()) as string)
    for (const word of ['Okoro Trading', 'INV-0001', 'Sola Ventures', '₦50,000.00']) expect(words).toContain(word)
  })

  /** A mark or a picture is one record shown in five places. */
  it('carries a signature and a photo to the page, and takes them off again', async () => {
    const draw = async (across: number) => {
      const pad = (await page.getByLabel('Signing area').boundingBox()) as { x: number; y: number }
      await page.mouse.move(pad.x + 20, pad.y + 40)
      await page.mouse.down()
      await page.mouse.move(pad.x + across, pad.y + 70, { steps: 6 })
      await page.mouse.up()
      await button('Use this').click()
    }
    const saved = page.getByRole('img', { name: 'Default signature' })
    await page.goto(`${origin}/settings/signature`)
    await button('Tap to sign').click()
    await draw(120)
    const first = await saved.getAttribute('src')
    await page.waitForTimeout(500)
    await page.reload()
    expect(await saved.getAttribute('src'), 'the signature did not outlive a reload').toBe(first)
    await button('Start again').click()
    await draw(200)
    await page.waitForFunction((was) => ![...document.images].some((image) => image.src === was), first)
    const mark = (await saved.getAttribute('src')) as string
    await page.waitForTimeout(500)

    await page.goto(`${origin}/new/quotation`)
    await page.waitForURL(/edit/)
    const draft = page.url()
    await button(/Choose who/).click()
    await page.getByText('Okoro Trading').first().click()
    await button('Items').first().click()
    await page.getByLabel('Description').fill('Roofing sheet')
    await page.getByLabel('Qty').fill('3')
    await page.getByLabel('Unit price').fill('4000')
    await button('Add').first().click()
    const picture = (colour: string) =>
      page.evaluate((fill) => {
        const canvas = Object.assign(document.createElement('canvas'), { width: 40, height: 40 })
        const pen = canvas.getContext('2d') as CanvasRenderingContext2D
        pen.fillStyle = fill
        pen.fillRect(0, 0, 40, 40)
        return canvas.toDataURL('image/png').split(',')[1] as string
      }, colour)
    const choose = async (colour: string) => {
      const chooser = page.waitForEvent('filechooser')
      await button('Choose a picture').click()
      await (await chooser).setFiles({ name: 'goods.png', mimeType: 'image/png', buffer: Buffer.from(await picture(colour), 'base64') })
    }
    const goods = page.getByRole('img', { name: 'Photo of Roofing sheet' })
    await button('Add a photo to Roofing sheet').click()
    await choose('red')
    const red = await goods.first().getAttribute('src')
    await button('Change the photo of Roofing sheet').click()
    await choose('blue')
    await page.waitForFunction((was) => ![...document.images].some((image) => image.src === was), red)
    const blue = (await goods.first().getAttribute('src')) as string
    await page.waitForTimeout(1500)

    /** Which of the two the document's own page is drawing. */
    const drawn = async () => {
      await page.goto(draft.replace('/edit/', '/doc/'))
      await page.locator('main').first().waitFor()
      await page.waitForTimeout(800)
      const sources = await page.locator('img').evaluateAll((all) => all.map((image) => (image as HTMLImageElement).src))
      return { signature: sources.includes(mark), photo: sources.includes(blue), old: sources.includes(red as string) }
    }
    expect(await drawn()).toEqual({ signature: true, photo: true, old: false })

    await page.goto(draft)
    await button('Items').first().click()
    await button('Remove the photo of Roofing sheet').click()
    await page.waitForTimeout(1500)
    expect(await drawn()).toEqual({ signature: true, photo: false, old: false })

    // Taking the default away is for the next document, not for this one.
    await page.goto(`${origin}/settings/signature`)
    await button('Remove').click()
    await page.getByText('Nothing drawn yet.').waitFor()
    await page.waitForTimeout(500)
    await page.reload()
    await page.getByText('Nothing drawn yet.').waitFor()
    expect((await drawn()).signature).toBe(true)
  })

  /**
   * THE LOST PHONE. A backup nobody has put back is not a backup, so this one
   * goes into a second browser that has never seen the app, and is read there.
   */
  it('puts the backup back in a browser that has nothing', async () => {
    await page.goto(`${origin}/settings/data`)
    const [download] = await Promise.all([page.waitForEvent('download'), button(/Back up all/).click()])
    await page.getByText(/^Last backup: /).waitFor()
    expect(await page.getByRole('button', { name: 'Put a backup back' }).count()).toBe(0)
    const paths = ['/', '/customers', '/list/invoice', '/list/quotation', '/analytics']
    const before: string[] = []
    for (const path of paths) before.push(await text(path))

    const other = browserProfile()
    const old = { context, page }
    context = await other.start()
    try {
      const fresh = await openPage(context, origin)
      page = fresh.page
      const chooser = page.waitForEvent('filechooser')
      await button('Put a backup back').click()
      await (await chooser).setFiles(await download.path())
      await page.getByRole('dialog').getByText('Sola Ventures').waitFor()
      await button('Put it back').click()
      await page.getByRole('searchbox').waitFor()

      // Closed and opened, because records that live only until then are not back.
      await context.close()
      context = await other.start()
      page = (await openPage(context, origin)).page
      // A draft's number is a guess that carries this browser's own letters;
      // the ones already given out are compared as they stand.
      const lines = (seen: string) => seen.replace(/(Draft[^\n]*\n+|)([A-Z]{3}-\d{4})-\w{2}\b/g, '$1$2').split('\n')
      for (const [index, path] of paths.entries()) {
        expect(lines(await text(path)), path).toEqual(expect.arrayContaining(lines(before[index] ?? '')))
      }

      // It carries on from the last number a customer was given.
      await page.goto(`${origin}/new/invoice`)
      await page.waitForURL(/edit/)
      await button(/Choose who/).click()
      await page.getByText('Okoro Trading').first().click()
      await button('Items').first().click()
      await page.getByLabel('Description').fill('Sand')
      await page.getByLabel('Unit price').fill('700')
      await button('Add').first().click()
      await button('Review').first().click()
      await button(/^Save /).click()
      await page.waitForURL(/doc\//)
      const made = (await text(new URL(page.url()).pathname)).match(/INV-\d{4}/)?.[0]
      // Two were given out; the third was a draft's guess.
      expect(made).toBe('INV-0003')
      expect(fresh.complaints).toEqual([])
    } finally {
      await context.close()
      ;({ context, page } = old)
      other.forget()
    }
  }, 90_000)

  it('complained about nothing', () => {
    expect(complaints).toEqual([])
  })
})

/** The smallest picture there is. */
const DOT = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
)
