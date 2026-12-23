/**
 * SPEECH, HEARD BY THE REAL ENGINE, THROUGH THE REAL MICROPHONE PATH (§N).
 *
 * The browser is given a recording in place of a microphone and everything
 * after that is the app: permission, the one download, recording, working the
 * words out, the document — and all of it again with the network gone.
 */
import { join } from 'node:path'

import type { BrowserContext, Page } from 'playwright'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { serveSite } from './site'
import { ENABLED, browserProfile, openPage, setUp } from './walk'

const SPOKEN = join(process.cwd(), 'tools/browser/speech/order.wav')
const SPOKEN_MS = 7_600

describe.skipIf(!ENABLED)('speaking into a document', () => {
  let site: Awaited<ReturnType<typeof serveSite>>
  let person: ReturnType<typeof browserProfile>
  let context: BrowserContext

  beforeEach(async () => {
    site = await serveSite()
    person = browserProfile()
  })
  afterEach(async () => {
    await context.close()
    person.forget()
    await site.stop()
  })

  const start = async (microphone: string[]) => {
    context = await person.start(['--use-fake-device-for-media-stream', ...microphone])
    context.setDefaultTimeout(25_000)
    const elsewhere: string[] = []
    context.on('request', (request) => {
      if (!/^(blob|data):/.test(request.url()) && !request.url().startsWith(site.origin)) elsewhere.push(request.url())
    })
    const { page, complaints } = await openPage(context, site.origin)
    await setUp(page)
    return { page, complaints, elsewhere }
  }
  const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click()

  /** From "I have finished" to the words on screen, in milliseconds. */
  const speak = async (page: Page): Promise<number> => {
    await page.getByText('Listening…').waitFor()
    await page.waitForTimeout(SPOKEN_MS)
    const from = Date.now()
    await press(page, 'I have finished')
    await page.locator('[data-capture-items]').waitFor()
    return Date.now() - from
  }

  it('becomes a draft, and does again with no signal', async () => {
    const { page, complaints, elsewhere } = await start([
      '--use-fake-ui-for-media-stream',
      `--use-file-for-fake-audio-capture=${SPOKEN}%noloop`,
    ])
    await page.evaluate(() => navigator.serviceWorker.ready)

    await press(page, 'Say it out loud')
    // Nothing is fetched until its size has been read and agreed to.
    await page.getByText(/58 MB file once/).waitFor()
    await press(page, 'Download it')
    const waited = [await speak(page)]
    await press(page, 'Create the draft')
    await page.waitForURL(/\/edit\//)
    await page.getByRole('button', { name: 'Items' }).first().click()
    await page.getByText(/cement/i).first().waitFor()
    await page.getByText(/wire/i).first().waitFor()

    await page.goto(site.origin)
    await page.getByRole('searchbox').waitFor()
    await site.stop()
    await context.setOffline(true)
    await page.reload()
    await press(page, 'Say it out loud')
    waited.push(await speak(page))
    // Another go, from the same sheet.
    await press(page, 'Say it again')
    waited.push(await speak(page))
    const lines = await page
      .locator('[data-capture-items] input')
      .evaluateAll((boxes) => boxes.map((box) => (box as HTMLInputElement).value))
    expect(lines.join(' | ')).toMatch(/cement.*wire/i)
    // Heard as spoken words, written as figures.
    expect(lines.join(' ')).toContain('20')
    expect(lines.join(' ')).toContain('5000')
    expect(lines.join(' ')).toContain('1200')
    expect(elsewhere, 'what was said, or a request for the engine, left our site').toEqual([])
    expect(complaints).toEqual([])
    console.log(`words after ${waited.join(' ms, then offline ')} ms`)
  }, 120_000)

  it('says what to do when the microphone is refused', async () => {
    const { page } = await start([])
    // Browsers differ in how a test may answer "Block"; what the page is told does not.
    await page.evaluate(() => {
      navigator.mediaDevices.getUserMedia = () =>
        Promise.reject(new DOMException('Permission denied', 'NotAllowedError'))
    })
    await press(page, 'Say it out loud')
    await press(page, 'Download it')
    await page.getByText(/Permission was declined/).waitFor()
    await page.getByRole('button', { name: 'Try again' }).waitFor()
    await press(page, 'Continue manually')
    await page.waitForURL(/\/(edit|new)\//)
  })

  it('turns the microphone off when the sheet is closed part-way', async () => {
    const { page } = await start(['--use-fake-ui-for-media-stream'])
    await page.evaluate(() => {
      const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
      navigator.mediaDevices.getUserMedia = async (want) => {
        const stream = await real(want)
        ;(window as unknown as { heard: MediaStream }).heard = stream
        return stream
      }
    })
    await press(page, 'Say it out loud')
    await press(page, 'Download it')
    await page.getByText('Listening…').waitFor()
    await press(page, 'Cancel')
    await page.waitForFunction(() =>
      (window as unknown as { heard: MediaStream }).heard.getTracks().every((track) => track.readyState === 'ended'),
    )
  })
})
