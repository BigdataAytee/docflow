/**
 * EVERY PICTURE IS OUR OWN COPY, and is still there tomorrow.
 *
 * A request drew its picture from the file that had been picked, not from the
 * copy the app had stored. A phone clears its camera and share folders when it
 * likes, and the picture broke. So here each picture is added from a file that
 * is then deleted, and has to be drawn after a reload, a restart, and in
 * another browser with nothing in it but the backup.
 */
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type { BrowserContext, Page } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { serveSite } from './site'
import { ENABLED, browserProfile, openPage, setUp } from './walk'

describe.skipIf(!ENABLED)('every picture in the app', () => {
  const folder = mkdtempSync(join(tmpdir(), 'picked-'))
  const profiles = [browserProfile(), browserProfile()] as const
  let site: Awaited<ReturnType<typeof serveSite>>
  let context: BrowserContext
  let page: Page
  /** What each screen should draw, by name. */
  const screens = new Map<string, { path: string; pictures: number }>()

  const button = (name: string | RegExp) => page.getByRole('button', { name })

  /** Red, green or blue, in a file that is gone as soon as it has been picked. */
  async function pick(colour: string, press: () => Promise<void>): Promise<void> {
    const data = await page.evaluate((fill) => {
      const canvas = Object.assign(document.createElement('canvas'), { width: 300, height: 300 })
      const pen = canvas.getContext('2d') as CanvasRenderingContext2D
      pen.fillStyle = fill
      pen.fillRect(0, 0, 300, 300)
      return canvas.toDataURL('image/png').split(',')[1] as string
    }, colour)
    const path = join(folder, `${colour}.png`)
    writeFileSync(path, Buffer.from(data, 'base64'))
    const before = await page.locator('img').count()
    const chooser = page.waitForEvent('filechooser')
    await press()
    await (await chooser).setFiles(path)
    // Until it is there: a second was not always enough on a busy machine, and
    // leaving the page then leaves the picture behind.
    await expect.poll(() => page.locator('img').count(), { message: `${colour} was never shown`, timeout: 20_000 }).toBeGreaterThan(before)
    rmSync(path)
  }

  /** Every picture on it is drawn, and none of them from anything but our copy. */
  async function look(when: string): Promise<void> {
    for (const [name, { path, pictures }] of screens) {
      await page.goto(site.origin + path)
      await page.locator('main').first().waitFor()
      await expect
        .poll(() => page.locator('img').count(), { message: `${when}: ${name}`, timeout: 8_000 })
        .toBeGreaterThanOrEqual(pictures)
      await page.waitForTimeout(300)
      expect(await drawn(), `${when}: ${name}`).toEqual([])
    }
  }
  const drawn = (): Promise<string[]> =>
    page.locator('img').evaluateAll((all) =>
      (all as HTMLImageElement[])
        .filter((image) => !(image.complete && image.naturalWidth > 0) || !image.src.startsWith('data:'))
        .map((image) => `${image.alt} ${image.src.slice(0, 40)}`),
    )

  beforeAll(async () => {
    site = await serveSite()
    context = await profiles[0].start()
    page = (await openPage(context, site.origin)).page
    await setUp(page)
  }, 60_000)
  afterAll(async () => {
    await context.close()
    await site.stop()
    rmSync(folder, { recursive: true, force: true })
    profiles.forEach((one) => one.forget())
  })

  it('is added from a file that is then deleted', async () => {
    await page.goto(`${site.origin}/settings/company`)
    await pick('green', () => button('Upload').click())
    screens.set('the logo in Settings', { path: '/settings/company', pictures: 1 })

    await page.goto(`${site.origin}/settings/signature`)
    await button('Tap to sign').click()
    const pad = (await page.getByLabel('Signing area').boundingBox()) as { x: number; y: number }
    await page.mouse.move(pad.x + 20, pad.y + 40)
    await page.mouse.down()
    await page.mouse.move(pad.x + 120, pad.y + 70, { steps: 6 })
    await page.mouse.up()
    await button('Use this').click()
    await page.getByRole('img', { name: 'Default signature' }).waitFor()
    screens.set('the signature in Settings', { path: '/settings/signature', pictures: 1 })

    // A request, from a file, turned into a document, and gone back to: the way it broke.
    await page.goto(`${site.origin}/customers`)
    await button(/Add your first/).click()
    await page.getByLabel(/name/i).first().fill('Okoro & Sons')
    await button(/^Save/).click()
    await page.waitForURL(/customers\/.+/)
    await page.goto(`${site.origin}/requests`)
    const enquiry = join(folder, 'enquiry.png')
    copyFileSync(join(process.cwd(), 'tools/browser/fixtures/rfq-forklift.png'), enquiry)
    await button(/New request/).click()
    await page.getByLabel('Add a PDF or file').setInputFiles(enquiry)
    await page.getByRole('heading', { name: /^REQ-/ }).waitFor()
    await page.getByRole('progressbar').waitFor({ state: 'detached', timeout: 30_000 })
    rmSync(enquiry)
    const request = new URL(page.url()).pathname
    const later = button('Leave it blank for now')
    await later.waitFor({ timeout: 2_000 }).then(() => later.click(), () => undefined)
    await button('Create quotation').click()
    await page.waitForURL(/edit/)
    await button(/^From REQ-/).click()
    // Without a reload: this is where the broken one was.
    await page.getByRole('img').or(page.locator('main img')).first().waitFor()
    await expect.poll(drawn).toEqual([])

    // One finished document with a photo on it, so there is a PDF to look at.
    await page.goto(`${site.origin}/new/quotation`)
    await page.waitForURL(/edit/)
    await button(/Choose who/).click()
    await page.getByText('Okoro & Sons').first().click()
    await button('Items').first().click()
    await page.getByLabel('Description').fill('Granite')
    await page.getByLabel('Unit price').fill('9000')
    await button('Add').first().click()
    await button('Add a photo to Granite').click()
    await pick('red', () => button('Choose a picture').click())
    await button('Review').first().click()
    await button(/^Save /).click()
    await page.waitForURL(/doc\//)
    const issued = new URL(page.url()).pathname

    screens.set('the request', { path: request, pictures: 1 })
    screens.set('the list of requests', { path: '/requests', pictures: 1 })
    screens.set('the document', { path: issued, pictures: 3 })
    screens.set('Home', { path: '/', pictures: 1 })
    await look('at once')
  }, 90_000)

  it('is drawn after the browser was closed', async () => {
    await context.close()
    context = await profiles[0].start()
    page = (await openPage(context, site.origin)).page
    await look('after a restart')
  }, 60_000)

  it('is in the PDF', async () => {
    const pages = await jpegs()
    const seen = await page.evaluate(async (data) => {
      const image = new Image()
      image.src = `data:image/jpeg;base64,${data}`
      await image.decode()
      const canvas = Object.assign(document.createElement('canvas'), { width: image.naturalWidth, height: image.naturalHeight })
      const pen = canvas.getContext('2d') as CanvasRenderingContext2D
      pen.drawImage(image, 0, 0)
      const { data: dots } = pen.getImageData(0, 0, canvas.width, canvas.height)
      const count = { red: 0, green: 0 }
      for (let at = 0; at < dots.length; at += 4) {
        const [r = 0, g = 0, b = 0] = dots.subarray(at, at + 3)
        if (r > 200 && g < 60 && b < 60) count.red += 1
        if (r < 60 && g > 90 && g < 170 && b < 60) count.green += 1
      }
      return count
    }, pages[0] as string)
    expect(seen.green, 'the logo').toBeGreaterThan(500)
    expect(seen.red, 'the photo of the goods').toBeGreaterThan(200)
  }, 60_000)

  /** The pages of the document's PDF, as the pictures they are. */
  async function jpegs(): Promise<string[]> {
    const { path } = screens.get('the document') as { path: string }
    await page.goto(site.origin + path)
    await button('Share PDF').click()
    const coming = page.waitForEvent('download')
    await button('Save the PDF').click()
    const bytes = readFileSync((await (await coming).path()) as string)
    const found: string[] = []
    for (let at = bytes.indexOf('/DCTDecode'); at !== -1; at = bytes.indexOf('/DCTDecode', at + 1)) {
      const from = bytes.indexOf(Buffer.from([0xff, 0xd8, 0xff]), at)
      found.push(bytes.subarray(from, bytes.indexOf('endstream', from)).toString('base64'))
    }
    return found
  }

  it('is drawn in another browser, from the backup', async () => {
    await page.goto(`${site.origin}/settings/data`)
    const [download] = await Promise.all([page.waitForEvent('download'), button(/Back up all/).click()])
    const backup = join(folder, 'backup')
    await download.saveAs(backup)
    await context.close()
    context = await profiles[1].start()
    page = (await openPage(context, site.origin)).page
    const chooser = page.waitForEvent('filechooser')
    await button('Put a backup back').click()
    await (await chooser).setFiles(backup)
    await button('Put it back').click()
    await page.getByRole('searchbox').waitFor()
    await look('in another browser')
  }, 90_000)
})
