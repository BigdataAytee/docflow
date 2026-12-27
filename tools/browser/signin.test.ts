/**
 * SIGNING IN, FROM NOTHING TO AN INVOICE. The built app, a browser that is
 * closed and opened again, and a sign-in server that behaves as Supabase does:
 * an address is confirmed before it can be used, a link works once.
 */
import type { BrowserContext, Page } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { PROJECT, buildForAccount, recordsServer, signInServer, type Tables } from './account'
import { serveSite } from './site'
import { ENABLED, browserProfile, openPage, pdfText } from './walk'

const EMAIL = 'ada@example.com'

describe.skipIf(!ENABLED)('an account, from the first visit', () => {
  const profile = browserProfile()
  const server = signInServer()
  const tables: Tables = {}
  let site: Awaited<ReturnType<typeof serveSite>>
  let context: BrowserContext

  const start = async (): Promise<void> => {
    context = await profile.start()
    await recordsServer(context, tables, {}, server.answer)
  }
  beforeAll(async () => {
    site = await serveSite({ site: buildForAccount() })
    await start()
  }, 60_000)
  afterAll(async () => {
    await context.close()
    profile.forget()
    await site.stop()
  })

  const fill = async (page: Page, password: string): Promise<void> => {
    await page.getByLabel('Email').fill(EMAIL)
    await page.getByLabel('Password').fill(password)
  }
  const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click()
  const says = (page: Page, words: RegExp) => page.getByText(words).first().waitFor()

  it('is made, confirmed, named, kept, left and got back into', async () => {
    const { page, complaints } = await openPage(context, site.origin)
    await press(page, 'New here? Create an account')
    await fill(page, 'first-password')
    await press(page, 'Create an account')
    await says(page, /confirmation link to ada@example\.com/)
    // The link goes to where the app is, never to a phone's own address.
    expect(server.sent.at(-1)?.redirect).toBe(`${site.origin}/?link=confirm`)

    // Before it is opened.
    await press(page, 'Sign in')
    await says(page, /Open the confirmation link/)
    await press(page, 'Send the confirmation email again')
    await says(page, /^Sent\./)
    expect(server.sent).toHaveLength(2)

    await page.goto(server.link(site.origin))
    await page.getByRole('heading', { name: 'Name your business' }).waitFor()
    expect(new URL(page.url()).search).toBe('')
    await page.getByLabel('Business name').fill('Ada Stores')
    await page.getByLabel('Business country').selectOption('NG')
    await press(page, 'Create my business')
    await page.getByText('Ada Stores').first().waitFor()

    // Refreshed, and the browser closed and opened again.
    await page.reload()
    await page.getByText('Ada Stores').first().waitFor()
    await context.close()
    await start()
    const next = await openPage(context, site.origin)
    await next.page.getByText('Ada Stores').first().waitFor()

    await next.page.goto(`${site.origin}/settings/account`)
    await press(next.page, 'Sign out')
    await next.page.getByRole('dialog').getByRole('button', { name: 'Sign out' }).click()
    await next.page.getByRole('heading', { name: 'Sign in to DocFlow' }).waitFor()
    await next.page.reload()
    await next.page.getByRole('heading', { name: 'Sign in to DocFlow' }).waitFor()
    expect(complaints.concat(next.complaints).filter((said) => !/status of 4\d\d/.test(said))).toEqual([])
  }, 60_000)

  it('says what is wrong, each thing in its own words', async () => {
    const { page } = await openPage(context, site.origin)
    await fill(page, 'not-the-password')
    await press(page, 'Sign in')
    await says(page, /do not match/)
    await context.unroute(`${PROJECT}/**`)
    await context.route(`${PROJECT}/**`, (route) => route.abort('internetdisconnected'))
    await press(page, 'Sign in')
    await says(page, /No answer\. Check your internet/)
    await context.unroute(`${PROJECT}/**`)
    await recordsServer(context, tables, {}, server.answer)
  }, 30_000)

  it('replaces a forgotten password, with a link that works once', async () => {
    const { page } = await openPage(context, site.origin)
    await page.getByLabel('Email').fill(EMAIL)
    await press(page, 'Forgot your password?')
    await says(page, /reset link is on its way/)
    const link = server.link(site.origin)
    await page.goto(link)
    await page.getByRole('heading', { name: 'Choose a new password' }).waitFor()
    // A reload in the middle is not a way past it.
    await page.reload()
    await page.getByLabel('New password').fill('second-password')
    await press(page, 'Save new password')
    await page.getByText('Ada Stores').first().waitFor()

    await page.goto(`${site.origin}/settings/account`)
    await press(page, 'Sign out')
    await page.getByRole('dialog').getByRole('button', { name: 'Sign out' }).click()
    await page.getByRole('heading', { name: 'Sign in to DocFlow' }).waitFor()
    await page.goto(link)
    await says(page, /expired or has already been used/)
    await fill(page, 'first-password')
    await press(page, 'Sign in')
    await says(page, /do not match/)
    await fill(page, 'second-password')
    await press(page, 'Sign in')
    await page.getByText('Ada Stores').first().waitFor()
  }, 60_000)

  /** What the owner asks of the live site, with an account behind it. */
  it('then makes each document, a payment, a PDF, and finds an enquiry by a word on it', async () => {
    const { page, complaints } = await openPage(context, site.origin)
    const button = (name: string | RegExp) => page.getByRole('button', { name, ...(typeof name === 'string' ? { exact: true } : {}) })
    await page.getByText('Ada Stores').first().waitFor()
    await page.goto(`${site.origin}/customers`)
    await button(/Add your first/).click()
    await page.getByLabel(/name/i).first().fill('Okoro & Sons')
    await button(/^Save/).click()
    await page.waitForURL(/customers\/.+/)

    // Without somewhere to be paid, an invoice waits as a draft.
    await page.goto(`${site.origin}/settings/payment`)
    await button(/Bank transfer/).click()
    await page.getByLabel(/^Bank$/).fill('GTBank')
    await page.getByLabel(/Account number/).fill('0123456789')
    await page.getByLabel(/Account name/).fill('Ada Stores')
    await button('Save and close').click()
    await page.waitForTimeout(600)

    for (const [type, number] of [['quotation', 'QUO-0'], ['invoice', 'INV-0'], ['waybill', 'WAY-0']] as const) {
      await page.goto(`${site.origin}/list/${type}`)
      await button(/new|first/i).first().click()
      await page.waitForURL(/\/edit\//)
      await button(/Choose who/).click()
      await page.getByText('Okoro & Sons').first().click()
      if (type === 'waybill') {
        await page.getByLabel(/address/i).first().fill('12 Creek Road, Apapa')
        await button(/^Dispatch: /).click()
        await button(/15/).first().click()
      }
      await button(/^(Items|Goods)$/).first().click()
      await page.getByLabel('Description').fill('Bags of cement')
      await page.getByLabel('Qty').fill('10')
      if (type !== 'waybill') await page.getByLabel('Unit price').fill('5000')
      await button('Add').first().click()
      await button('Review').first().click()
      await button(/^Save /).click()
      await page.waitForURL(/\/doc\//)
      await page.getByText(new RegExp(number)).first().waitFor()
    }
    expect((tables['documents'] ?? []).map((row) => [row['type'], row['status']])).toEqual([['quotation', 'issued'], ['invoice', 'issued'], ['waybill', 'issued']])

    await page.goto(`${site.origin}/new/receipt`)
    await button('Payment towards money owed').click()
    await button(/Okoro & Sons/).first().click()
    await button(/INV-0/).first().click()
    await button('Record payment').click()
    await page.waitForURL(/\/doc\//)
    await page.getByText(/REC-0/).first().waitFor()

    await button('Share PDF').click()
    const coming = page.waitForEvent('download')
    await button('Save the PDF').click()
    const words = pdfText((await (await coming).path()) as string)
    for (const word of ['REC-0', 'Okoro & Sons', '₦50,000.00']) expect(words).toContain(word)

    await page.goto(`${site.origin}/requests`)
    await button(/New request/).click()
    await page.getByLabel('Add a PDF or file').setInputFiles('tools/browser/fixtures/rfq-forklift.png')
    await page.getByRole('heading', { name: /^REQ-/ }).waitFor()
    await page.getByRole('progressbar').waitFor({ state: 'detached', timeout: 30_000 })
    await page.waitForTimeout(500)
    // From the server, on a page that has just opened.
    await page.goto(`${site.origin}/requests`)
    await page.getByRole('searchbox').fill('P144347')
    await page.getByRole('button', { name: /^Pages of REQ-0001/ }).waitFor()
    await page.goto(`${site.origin}/list/invoice`)
    await page.getByText('INV-0001').first().waitFor()
    expect(complaints.filter((said) => !/status of 4\d\d/.test(said))).toEqual([])
  }, 120_000)
})
