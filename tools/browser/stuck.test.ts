/// <reference lib="dom" />
/**
 * A PHOTO NEVER HANGS (the owner's report of 23 Dec 2026).
 *
 * "Snapping a photo and returning to the app shows nothing. It just sits."
 * Each thing that can stop answering is made to, for real, and what has to
 * follow is the same: it says so, the picture is kept, it can be tried again or
 * typed in, and the photo after it is not held up. The clock is moved on by
 * hand, so nobody sits through the wait to prove that it ends.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { type Browser, type Page, chromium } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { launchOptions } from '../sweeps/serve'
import { serveSite } from './site'
import { ENABLED, openPage, setUp } from './walk'
import { cameraPhoto } from './photo'

const TYPE = 'Type the details in myself'
const AGAIN = 'Try reading it again'

describe.skipIf(!ENABLED)('a photo that gets stuck', () => {
  let site: Awaited<ReturnType<typeof serveSite>>
  let browser: Browser
  beforeAll(async () => {
    site = await serveSite()
    browser = await chromium.launch(launchOptions())
  })
  afterAll(async () => {
    await browser.close()
    await site.stop()
  })

  async function open(): Promise<Page> {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' })
    context.setDefaultTimeout(30_000)
    await context.addInitScript(() => {
      const jam = { opening: false, reading: false, opened: [] as number[] }
      Object.assign(window, { jam })
      // On a page that is never idle this answers after seven seconds. Here, never.
      HTMLCanvasElement.prototype.toBlob = () => undefined
      const dead = new WeakSet<Worker>()
      const post = Worker.prototype.postMessage
      Worker.prototype.postMessage = function (this: Worker, message: { action?: string; open?: Blob }, ...rest: never[]) {
        if (message?.open !== undefined) {
          jam.opened.push(message.open.size)
          if (jam.opening) return
        }
        // One that has stopped answers nothing more, whatever it is asked.
        if (jam.reading && message?.action === 'recognize') dead.add(this)
        if (dead.has(this)) return
        post.call(this, message, ...rest)
      }
    })
    const { page } = await openPage(context, site.origin)
    await setUp(page)
    await page.clock.install()
    await page.goto(`${site.origin}/requests`)
    return page
  }
  const jam = (page: Page, what: 'opening' | 'reading', on: boolean): Promise<void> =>
    page.evaluate(([one, now]) => void Object.assign((window as unknown as { jam: object }).jam, { [one]: now }), [what, on] as const)

  async function snap(page: Page, buffer: Buffer, name = 'IMG_1.jpg', mimeType = 'image/jpeg'): Promise<void> {
    await page.getByRole('button', { name: /New request/ }).click()
    await page.getByLabel('Take a photo').setInputFiles({ name, mimeType, buffer })
    await page.getByRole('heading', { name: /^REQ-/ }).waitFor()
  }
  /** To the list, past the one question a request may ask. */
  async function back(page: Page): Promise<void> {
    const skip = page.getByRole('button', { name: 'Leave it blank for now' })
    await page.waitForTimeout(400)
    if (await skip.isVisible()) await skip.click()
    await page.getByRole('button', { name: 'Done' }).click()
  }
  /** The words arrived, and a search finds the page by them; when not, what was on the screen instead. */
  async function read(page: Page, word = 'cement', number = 'REQ-0001'): Promise<void> {
    await back(page)
    await page.getByRole('searchbox').fill(word)
    await page
      .getByRole('button', { name: new RegExp(`^Pages of ${number}`) })
      .waitFor()
      .catch(async (cause: unknown) => {
        throw new Error(`Not read. The screen says:\n${await page.locator('body').innerText()}`, { cause })
      })
    await page.getByRole('searchbox').fill('')
  }

  it.each(['opening', 'reading'] as const)('says so when it stops while %s, and goes on', async (what) => {
    const page = await open()
    const photo = Buffer.from(await cameraPhoto(page), 'base64')
    await jam(page, what, true)
    await snap(page, photo)
    await page.getByRole('progressbar').first().waitFor()
    // Can be answered by hand from the start.
    await page.getByRole('button', { name: TYPE }).waitFor()
    // Long enough for the engine to be there, and to have been asked.
    await page.waitForTimeout(3_000)
    expect(await page.getByRole('progressbar').count()).toBe(1)
    await page.clock.fastForward(what === 'opening' ? 21_000 : 61_000)

    await page.getByText(/The picture is kept, but its words could not be read/).waitFor({ timeout: 5_000 })
    expect(await page.getByRole('progressbar').count(), 'still says it is being read').toBe(0)
    await page.getByRole('button', { name: TYPE }).waitFor()
    await jam(page, what, false)

    // The one after it is not held up.
    await back(page)
    await snap(page, Buffer.concat([photo, Buffer.from('two')]))
    await page.getByRole('progressbar').first().waitFor({ state: 'detached' })
    await read(page, 'cement', 'REQ-0002')

    // And the first can be tried again.
    await page.getByRole('button', { name: /REQ-0001/ }).last().click()
    await page.getByRole('button', { name: AGAIN }).click()
    await page.getByRole('button', { name: 'Page 1 of this enquiry' }).locator('img').waitFor()
    await page.getByText(/its words could not be read/).waitFor({ state: 'detached' })
    await page.getByRole('progressbar').first().waitFor({ state: 'detached' })
    await read(page)
    await page.context().close()
  }, 90_000)

  it('is read just the same where the drawing thread will not start', async () => {
    const page = await open()
    const photo = Buffer.from(await cameraPhoto(page), 'base64')
    await page.context().route(/draw\.worker/, (route) => route.abort())
    await snap(page, photo)
    await page.getByRole('progressbar').first().waitFor({ state: 'detached' })
    await read(page)
    await page.context().close()
  }, 60_000)

  it('makes a camera photo small once, and never opens it full size again', async () => {
    const page = await open()
    const photo = Buffer.from(await cameraPhoto(page), 'base64')
    await snap(page, photo)
    await page.getByRole('progressbar').first().waitFor({ state: 'detached' })
    await read(page)
    const opened = await page.evaluate(() => (window as unknown as { jam: { opened: number[] } }).jam.opened)
    expect(opened.filter((size) => size === photo.length), 'full-size openings').toHaveLength(1)
    expect(opened.length).toBeGreaterThan(1)
    await page.context().close()
  }, 60_000)

  it.each([['image/heic'], ['']])('reads an iPhone’s HEIC photo, called %j', async (type) => {
    const page = await open()
    await snap(page, readFileSync(join(process.cwd(), 'tools/browser/fixtures/iphone.heic')), 'IMG_0412.HEIC', type)
    await page.getByRole('progressbar').first().waitFor({ state: 'detached' })
    const picture = page.getByRole('button', { name: 'Page 1 of this enquiry' }).locator('img')
    expect(await picture.getAttribute('src')).toMatch(/^data:image\/(webp|jpeg)/)
    await read(page)
    await page.context().close()
  }, 60_000)

  it('says what happened when the phone closed the app behind the camera', async () => {
    const page = await open()
    await page.getByRole('button', { name: /New request/ }).click()
    const camera = page.waitForEvent('filechooser')
    await page.getByText('Take a photo').click()
    await camera
    await page.reload()
    await page.getByText(/Your phone closed this page while the camera was open/).waitFor()
    await page.reload()
    await page.getByRole('searchbox').waitFor()
    expect(await page.getByText(/Your phone closed this page/).count()).toBe(0)
    await page.context().close()
  }, 60_000)
})
