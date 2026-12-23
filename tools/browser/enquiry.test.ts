/**
 * EVERY WORD OF WHAT WAS DROPPED IN CAN BE FOUND, on the finished site.
 *
 * Real files, the real readers, the real search box: a test that stands in for
 * the reader cannot tell a reader that works from one that is switched off,
 * and one that was switched off is what this file is here for.
 *
 * `rfq-forklift.png` is an enquiry for a battery charger as a mail program
 * shows it, small lettering and the misspelt subject included. A customer's
 * own screenshot is not ours to publish: put it in `fixtures/private/`, which
 * git ignores, and it is held to the same words.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

import { type Browser, type Page, chromium } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { launchOptions } from '../sweeps/serve'
import { serveSite } from './site'
import { ENABLED, openPage, setUp } from './walk'

const FIXTURES = join(process.cwd(), 'tools/browser/fixtures')
const at = (name: string): string => join(FIXTURES, name)
const PRIVATE = at('private')

const WORDS = ['battery', 'charger', 'P144347', '48V', 'Sunlight', 'Agbara', 'forklift', 'Flour Mills', '0312456', 'LI-ION']

const PDF = 'application/pdf'

describe.skipIf(!ENABLED)('dropping in an enquiry', () => {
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

  async function open({ reader = true } = {}): Promise<{ page: Page; read: string[]; allow: () => Promise<void> }> {
    // A kept copy of the reader would answer in place of the one taken away.
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' })
    context.setDefaultTimeout(30_000)
    const read: string[] = []
    context.on('request', (request) => {
      if (request.url().includes('/read/')) read.push(request.url())
    })
    if (!reader) await context.route('**/read/**', (route) => route.abort())
    const { page } = await openPage(context, site.origin)
    await setUp(page)
    await page.goto(`${site.origin}/requests`)
    return { page, read, allow: () => context.unroute('**/read/**') }
  }

  /** Added from the files, then back at the list with nothing in the way. */
  async function add(page: Page, file: string | { name: string; mimeType: string; buffer: Buffer }): Promise<void> {
    await page.getByRole('button', { name: /New request/ }).click()
    await page.getByLabel('Add a PDF or file').setInputFiles(file)
    await landed(page)
  }
  /** On its page, and read: it is on its page long before that. */
  async function landed(page: Page): Promise<void> {
    await page.getByRole('heading', { name: /^REQ-/ }).waitFor({ timeout: 60_000 })
    await page.getByRole('progressbar').first().waitFor({ state: 'detached', timeout: 60_000 })
  }
  async function finds(page: Page, words: readonly string[]): Promise<void> {
    await page.goto(`${site.origin}/requests`)
    const box = page.getByRole('searchbox')
    const missed: string[] = []
    for (const word of words) {
      await box.fill(word)
      await page.waitForTimeout(100)
      if ((await page.getByRole('button', { name: /^Pages of REQ-/ }).count()) !== 1) missed.push(word)
    }
    expect(missed, 'on the page, and not found').toEqual([])
    await box.fill('zebra')
    await page.getByText('Nothing matched that search.').waitFor()
  }

  /** Leaving before it has finished would be leaving before it was saved. */
  async function readAgain(page: Page): Promise<void> {
    await page.getByRole('button', { name: 'Try reading it again' }).click()
    await page.getByText(/could not be read/).waitFor({ state: 'detached' })
    await page.getByRole('progressbar').first().waitFor({ state: 'detached' })
  }

  /** What Chromium prints is a real PDF, with its letters in it. */
  async function printed(html: string): Promise<Buffer> {
    const page = await browser.newPage()
    await page.setContent(html, { waitUntil: 'load' })
    const pdf = await page.pdf({ format: 'A4', printBackground: true })
    await page.close()
    return pdf
  }

  it('finds every word on a screenshot of an email', async () => {
    const { page, read } = await open()
    await add(page, at('rfq-forklift.png'))
    expect(await page.getByText(/could not be read/).count()).toBe(0)
    await finds(page, WORDS)
    expect(read.length, 'the reader was never asked').toBeGreaterThan(0)
    await page.context().close()
  })

  /** The words that must be found on each, beside it: `name.words`, one to a line. */
  const wordsOn = (name: string): readonly string[] =>
    readFileSync(join(PRIVATE, `${name}.words`), 'utf8').split('\n').filter((word) => word !== '')
  const real = existsSync(PRIVATE) ? readdirSync(PRIVATE).filter((name) => existsSync(join(PRIVATE, `${name}.words`))) : []
  it.skipIf(real.length === 0)('finds them on the customer’s own files', async () => {
    for (const name of real) {
      const { page } = await open()
      await add(page, join(PRIVATE, name))
      await finds(page, wordsOn(name))
      await page.context().close()
    }
  }, 180_000)

  /*
   * Drawn here, each letter leaning its own way, because nobody's real writing
   * is ours to put in a public repository. How real writing does is measured
   * and written down beside `TRUSTED` in the reader.
   */
  const writtenByHand = (page: Page): Promise<string> =>
    page.evaluate(() => {
      const canvas = Object.assign(document.createElement('canvas'), { width: 900, height: 500 })
      const pen = canvas.getContext('2d') as CanvasRenderingContext2D
      pen.fillStyle = '#f4efe2'
      pen.fillRect(0, 0, 900, 500)
      pen.fillStyle = '#33406b'
      for (const [row, line] of ['20 bags of cement', '5 kg roofing nails', 'before Friday'].entries()) {
        let across = 50
        for (const [at, letter] of [...line].entries()) {
          pen.save()
          pen.translate(across, 120 + row * 130 + Math.sin(at * 1.7) * 14)
          pen.rotate(Math.sin(at * 2.3 + row) * 0.45)
          pen.transform(1, 0, -0.45, 1, 0, 0)
          pen.font = `italic ${52 + Math.sin(at * 3.1) * 12}px serif`
          pen.fillText(letter, 0, 0)
          across += pen.measureText(letter).width * 0.86
          pen.restore()
        }
      }
      return canvas.toDataURL('image/png').split(',')[1] as string
    })

  it('keeps a note written by hand, says it could not be read, and takes it typed in', async () => {
    const { page } = await open()
    await add(page, { name: 'note.png', mimeType: 'image/png', buffer: Buffer.from(await writtenByHand(page), 'base64') })
    await page.getByText(/handwriting usually cannot be/).waitFor()
    if (process.env['KEEP_NOTE'] !== undefined) await page.screenshot({ path: process.env['KEEP_NOTE'] })
    await page.getByRole('button', { name: 'Type the details in myself' }).click()
    await page.keyboard.type('20 bags of cement\n5 kg of roofing nails')
    await page.getByRole('button', { name: 'Save' }).click()
    await page.getByText('Typed in by you').waitFor()
    // It becomes a quotation like any other request, items and all.
    const request = page.url()
    await page.getByRole('button', { name: 'Create quotation' }).click()
    await page.waitForURL(/edit/)
    await page.getByRole('button', { name: 'Items' }).first().click()
    await page.getByText('roofing nails').first().waitFor()
    await page.goto(request)
    await page.getByText('Typed in by you').waitFor()
    await finds(page, ['roofing nails', '20 bags', 'cement'])
    await page.context().close()
  })

  it('says when a page was not read, and reads it when asked again', async () => {
    const { page, allow } = await open({ reader: false })
    await add(page, at('rfq-forklift.png'))
    await page.getByText('The words on this could not be read, so a search will not find them.').waitFor()
    await page.goto(`${site.origin}/requests`)
    await page.getByText('Words not read').waitFor()
    await page.getByRole('searchbox').fill('battery')
    await page.getByText(/^Not searched, because their words were never read: 1/).waitFor()

    await allow()
    await page.getByRole('searchbox').fill('')
    await page.getByRole('button', { name: /REQ-0001/ }).last().click()
    await readAgain(page)
    await finds(page, WORDS)
    expect(await page.getByText('Words not read').count()).toBe(0)
    await page.context().close()
  }, 90_000)

  it('gives up on a PDF reader that never starts, and says so', async () => {
    const pdf = await printed('<p>Tender for conveyor rollers, reference QX-7781, forty pieces for Ikorodu.</p>')
    const { page } = await open()
    await page.context().route('**/pdf.worker*', (route) => route.abort())
    await add(page, { name: 'tender.pdf', mimeType: PDF, buffer: pdf })
    await page.getByText(/could not be read/).waitFor()
    await page.context().unroute('**/pdf.worker*')
    await readAgain(page)
    await finds(page, ['conveyor', 'QX7781'])
    await page.context().close()
  })

  it('takes a typed PDF’s own words, page by page, without the picture reader', async () => {
    const pdf = await printed(
      `<h1>Request for quotation P200911</h1><p>Hydraulic pump 32A66-10101 for the Agbara plant, two pieces.</p>
       <div style="break-before:page"><p>Second page: coupling flange ZX-440, twelve pieces, delivered to Apapa.</p></div>
       <div style="break-before:page"><p>Third page: general conditions of supply and payment within thirty days.</p></div>`,
    )
    const { page, read } = await open()
    await add(page, { name: 'rfq.pdf', mimeType: PDF, buffer: pdf })
    expect(await page.getByRole('button', { name: /^Page \d of this enquiry/ }).count()).toBe(3)
    await page.getByRole('button', { name: 'Save rfq.pdf' }).waitFor()
    await finds(page, ['32A66-10101', 'hydraulic', 'ZX440', 'flange', 'thirty days'])
    expect(read, 'a PDF with words in it went to the picture reader').toEqual([])

    // The second page, with the word lit up where it is printed.
    await page.getByRole('searchbox').fill('flange')
    await page.getByRole('button', { name: /^Pages of REQ-/ }).click()
    await page.getByText('2 of 3').waitFor()
    await page.getByTestId('lit').first().waitFor()
    await page.context().close()
  })

  it('reads a scanned PDF as pictures', async () => {
    const picture = readFileSync(at('rfq-forklift.png')).toString('base64')
    const pdf = await printed(`<img style="width:100%" src="data:image/png;base64,${picture}">`)
    const { page, read } = await open()
    await add(page, { name: 'scan.pdf', mimeType: PDF, buffer: pdf })
    await finds(page, WORDS)
    expect(read.length).toBeGreaterThan(0)
    await page.context().close()
  })

  it('takes the words out of Word and Excel files', async () => {
    const { page } = await open()
    await add(page, at('enquiry.docx'))
    await finds(page, ['gearbox', '77-A41', 'seals'])
    await page.getByRole('searchbox').fill('')
    await add(page, at('enquiry.xlsx'))
    await finds(page, ['impeller', '880215'])
    await page.getByRole('searchbox').fill('')
    await add(page, at('enquiry.xls'))
    await finds(page, ['KX-70419', 'shelf 419'])
    await page.context().close()
  })

  it('keeps a file it cannot read, by name, and says it was not read', async () => {
    const { page } = await open()
    await add(page, { name: 'drawing.dwg', mimeType: 'application/acad', buffer: Buffer.from([0x41, 0, 1, 2, 255, 254, 0]) })
    await page.getByText(/this kind cannot be read here/).waitFor()
    expect(await page.getByRole('button', { name: 'Try reading it again' }).count()).toBe(0)
    const [saved] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Save drawing.dwg' }).click(),
    ])
    expect(readFileSync(await saved.path())).toEqual(Buffer.from([0x41, 0, 1, 2, 255, 254, 0]))

    await page.goto(`${site.origin}/requests`)
    await add(page, at('locked.pdf'))
    await page.getByText(/wants a password/).waitFor()

    await page.goto(`${site.origin}/requests`)
    await page.getByText('drawing.dwg').waitFor()
    await page.getByText('File kept, not read').waitFor()
    await page.getByText('Needs a password').waitFor()
    await page.context().close()
  })

  /** The same bytes, by the two ways in that have no button. */
  it.each(['drop', 'paste'] as const)('takes a PDF by %s', async (way) => {
    const pdf = await printed('<p>Tender for conveyor rollers, reference QX-7781, forty pieces for Ikorodu.</p>')
    const { page } = await open()
    await page.getByText('No enquiries yet').waitFor()
    await page.evaluate(
      `(() => {
        const bytes = Uint8Array.from(atob('${pdf.toString('base64')}'), (c) => c.charCodeAt(0))
        const data = new DataTransfer()
        data.items.add(new File([bytes], 'tender.pdf', { type: 'application/pdf' }))
        const options = { bubbles: true, cancelable: true }
        document.body.dispatchEvent('${way}' === 'drop'
          ? new DragEvent('drop', { ...options, dataTransfer: data })
          : new ClipboardEvent('paste', { ...options, clipboardData: data }))
      })()`,
    )
    await landed(page)
    await page.getByRole('button', { name: 'Save tender.pdf' }).waitFor()
    await finds(page, ['conveyor', 'QX7781', 'Ikorodu'])
    await page.context().close()
  })
})
