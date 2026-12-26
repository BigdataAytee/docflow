/**
 * A barcode held up to a camera, in the finished site: named once, known the
 * next time, and with no signal. The camera is a film of a printed code.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { BrowserContext, Page } from 'playwright'

import { serveSite } from './site'
import { ENABLED, browserProfile, openPage, setUp } from './walk'

const CODE = '5901234123457'
const LEFT = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011']
const FIRST = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL']
const flip = (bits: string): string => [...bits].map((bit) => (bit === '1' ? '0' : '1')).join('')

function bars(code: string): string {
  const digits = [...code].map(Number)
  const left = digits.slice(1, 7).map((digit, at) => (FIRST[digits[0]!]![at] === 'L' ? LEFT[digit]! : [...flip(LEFT[digit]!)].reverse().join('')))
  return `101${left.join('')}01010${digits.slice(7).map((digit) => flip(LEFT[digit]!)).join('')}101`
}

/** Held a little crooked, on a grey table. */
function film(code: string): Buffer {
  const [wide, high] = [640, 480]
  const drawn = bars(code)
  const light = Buffer.alloc(wide * high, 120)
  for (let y = 110; y < 370; y += 1)
    for (let x = 90; x < 550; x += 1) {
      const at = Math.floor((x - 176 - (y - 240) * 0.08) / 3)
      light[y * wide + x] = y > 150 && y < 330 && drawn[at] === '1' ? 35 : 215
    }
  const frame = Buffer.concat([Buffer.from('FRAME\n'), light, Buffer.alloc((wide * high) / 2, 128)])
  return Buffer.concat([Buffer.from(`YUV4MPEG2 W${wide} H${high} F10:1 Ip A1:1 C420jpeg\n`), ...Array.from({ length: 5 }, () => frame)])
}

describe.skipIf(!ENABLED)('scanning a barcode, in the browser', () => {
  let site: Awaited<ReturnType<typeof serveSite>>
  let person: ReturnType<typeof browserProfile>
  let context: BrowserContext
  let dir: string

  beforeEach(async () => {
    site = await serveSite()
    person = browserProfile()
    dir = mkdtempSync(join(tmpdir(), 'docflow-code-'))
    writeFileSync(join(dir, 'code.y4m'), film(CODE))
  })
  afterEach(async () => {
    await context.close()
    person.forget()
    rmSync(dir, { recursive: true })
    await site.stop()
  })

  const start = async (flags: string[]) => {
    context = await person.start(flags)
    const opened = await openPage(context, site.origin)
    await setUp(opened.page)
    return opened
  }
  const items = async (page: Page) => {
    await page.goto(`${site.origin}/new/invoice`)
    await page.waitForURL(/edit/)
    await page.getByRole('button', { name: 'Items' }).first().click()
  }
  const scan = (page: Page) => page.getByRole('button', { name: 'Scan a barcode' })
  const camera = ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream']

  it('asks what a new one is, and fills it in the next time with no signal', async () => {
    const { page, complaints } = await start([...camera, `--use-file-for-fake-video-capture=${join(dir, 'code.y4m')}`])
    await items(page)
    await scan(page).click()
    await page.getByText(`New barcode ${CODE}`).waitFor({ timeout: 20_000 })
    expect(await page.locator('video').count()).toBe(0)
    if (process.env.LOOK !== undefined) await page.screenshot({ path: `${process.env.LOOK}/code-new.png` })
    await page.getByLabel('Description').fill('Bag of cement')
    await page.getByLabel(/price/i).first().fill('9500')
    await page.getByRole('button', { name: 'Add', exact: true }).click()
    await page.getByRole('button', { name: /Bag of cement/ }).first().waitFor()

    // The reader is kept for offline use a while after the first visit.
    const kept = () => page.evaluate(async () => (await (await caches.open('docflow-engines')).keys()).some(({ url }) => url.endsWith('zxing_reader.wasm')))
    for (let second = 0; second < 40 && !(await kept()); second += 1) await page.waitForTimeout(1000)
    expect(await kept()).toBe(true)
    await context.setOffline(true)
    await items(page)
    await scan(page).click()
    await page.waitForFunction(() => document.querySelector<HTMLInputElement>('input[aria-label="Description"]')?.value === 'Bag of cement', null, { timeout: 20_000 })
    expect(await page.getByLabel(/price/i).first().inputValue()).toMatch(/9,?500/)
    expect(complaints).toEqual([])
  }, 90_000)

  it('says so when the camera is refused, and shows no button where there is none', async () => {
    const { page } = await start(['--use-fake-device-for-media-stream'])
    // What a browser answers when somebody says no. The one CI runs has nobody
    // to ask, and says "not supported" instead.
    await page.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = async () => {
        throw new DOMException('Permission denied', 'NotAllowedError')
      }
    })
    await items(page)
    await scan(page).click()
    await page.getByText(/The camera is not allowed/).waitFor()
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
    await page.getByLabel('Description').fill('Typed instead')
    await page.addInitScript(() => {
      navigator.mediaDevices.enumerateDevices = async () => []
    })
    await items(page)
    await page.getByLabel('Description').waitFor()
    await page.waitForTimeout(300)
    expect(await scan(page).count()).toBe(0)
  }, 60_000)
})
