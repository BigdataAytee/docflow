/**
 * WHERE EACH SAVE ENDS UP.
 *
 * Save is the end of the job, so it ends on the document: never back among the
 * steps, never on another document, and with Back leading out rather than into
 * the steps again. Making one document FROM another opens the new one to be
 * looked at, because nothing is issued unseen (§G), and its Save ends on it.
 */
import type { Browser, Page } from 'playwright'
import { chromium } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { launchOptions } from '../sweeps/serve'
import { serveSite } from './site'
import { ENABLED, openPage, setUp } from './walk'

describe.skipIf(!ENABLED)('where each save ends up', () => {
  let site: Awaited<ReturnType<typeof serveSite>>
  let browser: Browser
  let page: Page
  /** The finished one of each type, to be opened again. */
  const finished = new Map<string, string>()
  const button = (name: string | RegExp) => page.getByRole('button', { name })
  const here = (): string => new URL(page.url()).pathname
  const idHere = (): string => here().split('/').pop() as string

  beforeAll(async () => {
    site = await serveSite()
    browser = await chromium.launch(launchOptions())
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
    context.setDefaultTimeout(8_000)
    page = (await openPage(context, site.origin)).page
    await setUp(page)
    await page.goto(`${site.origin}/customers`)
    await button(/Add your first/).click()
    await page.getByLabel(/name/i).first().fill('Okoro & Sons')
    await button(/^Save/).click()
    await page.waitForURL(/customers\/.+/)
    await page.goto(`${site.origin}/settings/payment`)
    await button(/Bank transfer/).click()
    await page.getByLabel(/^Bank$/).fill('GTBank')
    await page.getByLabel(/Account number/).fill('0123456789')
    await page.getByLabel(/Account name/).fill('Sola Ventures')
    await button('Save and close').click()
    await page.waitForTimeout(600)
  }, 60_000)
  afterAll(async () => {
    await browser.close()
    await site.stop()
  })

  /** From its list, as somebody would, so there is somewhere for Back to go. */
  async function start(type: string): Promise<string> {
    await page.goto(`${site.origin}/list/${type}`)
    await button(/new|first/i).first().click()
    await page.waitForURL(/\/edit\//)
    return idHere()
  }
  async function fill(type: string): Promise<void> {
    await button(/Choose who/).click()
    await page.getByText('Okoro & Sons').first().click()
    if (type === 'waybill') await page.getByLabel(/address/i).first().fill('12 Creek Road, Apapa')
    await button(/^(Items|Goods)$/).first().click()
    await page.getByLabel('Description').fill('Bags of cement')
    await page.getByLabel('Qty').fill('10')
    if (type !== 'waybill') await page.getByLabel('Unit price').fill('5000')
    await button('Add').first().click()
  }
  async function save(): Promise<void> {
    await button('Review').first().click()
    await button(/^Save /).click()
  }
  /** On that document, out of the steps, and Back does not lead into them. */
  async function endsOn(id: string, said?: RegExp): Promise<void> {
    await page.waitForURL(`**/doc/${id}`)
    await button('Next').waitFor({ state: 'detached' })
    if (said !== undefined) await page.getByText(said).first().waitFor()
  }

  for (const type of ['invoice', 'quotation', 'waybill']) {
    it(`${type}: an unfinished one is kept, shown, and says what it wants`, async () => {
      const id = await start(type)
      await save()
      await endsOn(id, /Saved as a draft\./)
      await page.getByText('Choose who this is for').waitFor()
      // To the step it names, and Save comes back to the same place.
      await button('Fix this').first().click()
      await page.waitForURL(`**/edit/${id}`)
      await save()
      await endsOn(id)
      await button('Back').first().click()
      await page.waitForURL(`**/list/${type}`)
    })
    it(`${type}: a finished one is issued and shown`, async () => {
      const id = await start(type)
      await fill(type)
      if (type === 'waybill') {
        // The date it goes out is on the first step, which is where this leads.
        await save()
        await endsOn(id, /Add the dispatch date/)
        await button('Fix this').click()
        await button(/^Dispatch: /).click()
        await button(/15/).first().click()
      }
      await save()
      await endsOn(id, new RegExp(`${{ invoice: 'INV', quotation: 'QUO', waybill: 'WAY' }[type] ?? ''}-0`))
      expect(await page.getByText('Saved as a draft.').count(), await page.locator('main').innerText()).toBe(0)
      finished.set(type, id)
      await button('Back').first().click()
      await page.waitForURL(`**/list/${type}`)
    })
  }

  it('leaving without saving shows the document too', async () => {
    const id = await start('quotation')
    await fill('quotation')
    await button('Cancel').first().click()
    await endsOn(id)
  })

  async function open(type: string): Promise<string> {
    const id = finished.get(type) as string
    await page.goto(`${site.origin}/doc/${id}`)
    await button('Share PDF').waitFor()
    return id
  }
  const more = async (name: string | RegExp): Promise<void> => {
    if ((await button(name).count()) === 0) await button(/^More/).click()
    await button(name).first().click()
  }

  it('a quotation turned into an invoice ends on the invoice', async () => {
    const from = await open('quotation')
    await more(/^Convert/)
    await page.getByRole('dialog').getByRole('button', { name: /invoice/i }).first().click()
    await page.waitForURL(/\/edit\//)
    const made = idHere()
    expect(made).not.toBe(from)
    await save()
    await endsOn(made, /INV-0/)
    await button('Back').first().click()
    await page.waitForURL(`**/doc/${from}`)
  })

  it('a changed copy of a quotation ends on the copy', async () => {
    const from = await open('quotation')
    await more('Edit')
    await page.waitForURL(/\/edit\//)
    const made = idHere()
    expect(made).not.toBe(from)
    await save()
    await endsOn(made)
  })

  it('a payment ends on the invoice it paid', async () => {
    const id = await open('invoice')
    await button('Record a payment').click()
    await page.locator('input[inputmode=decimal]').last().fill('20000')
    await button('Record it').click()
    await page.getByText('Payment saved').waitFor()
    expect(here()).toBe(`/doc/${id}`)
  })

  it('a receipt for a bill ends on the receipt, issued', async () => {
    await page.goto(`${site.origin}/new/receipt`)
    await button('Payment towards money owed').click()
    await button(/Okoro & Sons/).first().click()
    await button(/INV-0/).first().click()
    await button('Record payment').click()
    await page.waitForURL(/\/doc\//)
    await page.getByText(/REC-0/).first().waitFor()
    expect(await button('Carry on editing').count()).toBe(0)
  })

  it('a cash sale is opened to be looked at, and ends on its receipt', async () => {
    await page.goto(`${site.origin}/new/receipt`)
    await button('New sale / cash payment').click()
    await page.getByLabel('Received from').fill('Mama Bisi')
    await page.getByLabel('How much came in?').fill('50000')
    await button('Record it').click()
    await page.waitForURL(/\/edit\//)
    const id = idHere()
    await save()
    await endsOn(id, /REC-0/)
    expect(await button('Carry on editing').count()).toBe(0)
  })

  it('a request answered before it is finished ends on the quotation, and Back on the request', async () => {
    await page.goto(`${site.origin}/requests`)
    await button(/New request/).click()
    await page.getByLabel('Add a PDF or file').setInputFiles('tools/browser/fixtures/rfq-forklift.png')
    await page.getByRole('heading', { name: /^REQ-/ }).waitFor()
    await page.getByRole('progressbar').waitFor({ state: 'detached', timeout: 30_000 })
    const request = here()
    const later = button('Leave it blank for now')
    await later.waitFor({ timeout: 2_000 }).then(() => later.click(), () => undefined)
    await button('Create quotation').click()
    await page.waitForURL(/\/edit\//)
    const made = idHere()
    await save()
    await endsOn(made, /Saved as a draft\./)
    await button('Back').first().click()
    await page.waitForURL(`**${request}`)
  })
})
