/**
 * THE ONE-FILE DEMO READS WHAT IS PUT IN IT.
 *
 * It is a different build from the site, and it was the one where the reader
 * was switched off while every test of the site passed. So it is built here,
 * opened from the disk as somebody would, and also inside a page as locked
 * down as the one it is shown in.
 */
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'

import { type Browser, type FrameLocator, type Page, chromium } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { launchOptions } from '../sweeps/serve'
import { ENABLED } from './walk'

const FILE = join(process.cwd(), 'docflow-demo.html')
const SCREENSHOT = join(process.cwd(), 'tools/browser/fixtures/rfq-forklift.png')

/** Scripts written in the page, nothing fetched from anywhere, no storage of ours. */
const POLICY =
  "default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval' blob:; worker-src blob:; " +
  "style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none'"

describe.skipIf(!ENABLED)('the one-file demo', () => {
  let browser: Browser
  beforeAll(async () => {
    execFileSync('npm', ['run', 'demo:file'], { stdio: 'ignore' })
    browser = await chromium.launch(launchOptions())
  }, 120_000)
  afterAll(() => browser.close())

  async function addsAndFinds(owner: Page, app: Page | FrameLocator, file: string | { name: string; mimeType: string; buffer: Buffer }, words: readonly string[]): Promise<void> {
    // "Who is this from?" may open at any moment after the words are read.
    const who = app.getByRole('button', { name: 'Leave it blank for now' })
    await owner.addLocatorHandler(who, () => who.dispatchEvent('click'))
    await app.getByText('Requests', { exact: true }).first().click()
    await app.getByRole('button', { name: /New request/ }).click()
    await app.getByLabel('Add a PDF or file').setInputFiles(file)
    await app.getByRole('heading', { name: 'REQ-0004' }).waitFor({ timeout: 60_000 })
    await app.getByRole('button', { name: 'Done' }).click()
    const box = app.getByRole('searchbox')
    for (const word of words) {
      await box.fill(word)
      await app.getByRole('button', { name: /^Pages of REQ-0004/ }).waitFor({ timeout: 5_000 })
    }
    await box.fill('')
    await app.getByRole('button', { name: 'Home' }).or(app.getByRole('link', { name: 'Home' })).first().click()
  }

  it('finds the words on a screenshot, opened from the disk', async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
    await page.goto(`file://${FILE}`)
    await addsAndFinds(page, page, SCREENSHOT, ['battery', 'P144347', 'Agbara', '48V'])
    await page.close()
  })

  it('and inside a page that allows it nothing, a PDF too', async () => {
    const server = createServer((request, response) => {
      const inner = request.url === '/demo'
      response.writeHead(200, { 'content-type': 'text/html', ...(inner ? { 'content-security-policy': POLICY } : {}) })
      response.end(
        inner
          ? readFileSync(FILE)
          : '<iframe src="/demo" sandbox="allow-scripts allow-forms" style="width:390px;height:844px;border:0"></iframe>',
      )
    })
    await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready))
    const address = server.address()
    const page = await browser.newPage()
    const print = await browser.newPage()
    await print.setContent('<p>Enquiry for conveyor rollers, reference QX-7781, forty pieces.</p>')
    const buffer = await print.pdf()
    for (const [file, words] of [
      [SCREENSHOT, ['battery', 'P144347', 'Agbara']],
      [{ name: 'rfq.pdf', mimeType: 'application/pdf', buffer }, ['conveyor', 'QX7781']],
    ] as const) {
      await page.goto(`http://127.0.0.1:${typeof address === 'object' && address !== null ? address.port : 0}/`)
      await addsAndFinds(page, page.frameLocator('iframe'), file, words)
    }
    expect(page.isClosed()).toBe(false)
    server.closeAllConnections()
    server.close()
    await page.close()
  }, 120_000)
})
