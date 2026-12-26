/**
 * SPEAKING, IN THE BUILT APP. The browser's own service is a company's server,
 * so a stand-in says the words; the sheet, the reader of orders and the draft
 * are the real ones. The last test leaves the browser's own in place, with
 * nothing to talk to: it has to say so and not wait.
 */
import type { BrowserContext, Page } from 'playwright'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { serveSite } from './site'
import { ENABLED, browserProfile, openPage, setUp } from './walk'

const ORDER = ['Invoice for Okoro and Sons', 'twenty bags of cement at five thousand naira each', 'and three rolls of wire at 1200']

describe.skipIf(!ENABLED)('speaking into a document', () => {
  let site: Awaited<ReturnType<typeof serveSite>>
  let person: ReturnType<typeof browserProfile>
  let context: BrowserContext

  beforeEach(async () => {
    site = await serveSite()
    person = browserProfile()
    context = await person.start(['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'])
  })
  afterEach(async () => {
    await context.close()
    person.forget()
    await site.stop()
  })

  /** Written as the browser will read it: compiled, it asks for helpers the page does not have. */
  const standIn = (error = '') =>
    context.addInitScript(`
      window.SpeechRecognition = window.webkitSpeechRecognition = function () {
        const order = ${JSON.stringify(ORDER)}
        this.start = () => setTimeout(() => {
          if ('${error}' !== '') {
            this.onerror({ error: '${error}' })
            return this.onend()
          }
          this.onstart()
          order.forEach((_piece, at) => setTimeout(() => this.onresult({ results: order.slice(0, at + 1).map((transcript) => [{ transcript }]) }), 100 * (at + 1)))
        }, 50)
        this.stop = () => setTimeout(() => this.onend(), 50)
        this.abort = () => { window.off = true }
      }`)
  const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click()

  it('becomes a draft', async () => {
    await standIn()
    const { page, complaints } = await openPage(context, site.origin)
    await setUp(page)
    await press(page, 'Say it out loud')
    await page.getByText(/sent to them/).waitFor()
    await page.getByText(/rolls of wire/).waitFor()
    await press(page, 'I have finished')
    await page.locator('[data-capture-items]').waitFor()
    const lines = await page.locator('[data-capture-items] input').evaluateAll((boxes) => boxes.map((box) => (box as HTMLInputElement).value).join(' '))
    // Heard as spoken words, written as figures.
    for (const figure of ['20', '5000', '1200']) expect(lines).toContain(figure)
    await press(page, 'Create the draft')
    await page.waitForURL(/\/edit\//)
    await page.getByRole('button', { name: 'Items' }).first().click()
    await page.getByText(/cement/i).first().waitFor()
    expect(complaints).toEqual([])
  }, 60_000)

  it('says what to do when the microphone is refused, and lets go of it when left', async () => {
    await standIn('not-allowed')
    const { page } = await openPage(context, site.origin)
    await setUp(page)
    await press(page, 'Say it out loud')
    await page.getByText(/Permission was declined/).waitFor()
    await page.getByRole('button', { name: 'Try again' }).waitFor()
    await press(page, 'Continue manually')
    await page.waitForURL(/\/(edit|new)\//)
    await standIn()
    await page.goto(site.origin)
    await press(page, 'Say it out loud')
    await page.getByRole('button', { name: 'I have finished' }).waitFor()
    await press(page, 'Cancel')
    await page.waitForFunction(() => (window as unknown as { off?: boolean }).off === true)
  }, 60_000)

  it('does not wait for a service that is not there', async () => {
    const { page } = await openPage(context, site.origin)
    await setUp(page)
    await press(page, 'Say it out loud')
    await page.locator('[data-capture-refused]').waitFor({ timeout: 50_000 })
    await page.getByRole('button', { name: 'Continue manually' }).waitFor()
  }, 90_000)
})
