/// <reference lib="dom" />
/**
 * THE LONG WAITS: the first visit over a phone's connection, a photo from the
 * camera, a PDF in, a PDF out. Beside `speed.test.ts`, which times the screens.
 *
 * `SPEED=report` prints every request of the first visit as well, at a poor
 * connection as well as a good one, and holds nothing to a budget.
 */
import type { BrowserContext, Page } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { buildForAccount } from './account'
import { cameraPhoto } from './photo'
import { serveSite } from './site'
import { ENABLED, browserProfile, openPage, setUp } from './walk'

const REPORT = process.env.SPEED === 'report'
/** As `speed.test.ts` slows it; slower still when looking for what is slow. */
const SLOW = REPORT ? 6 : 4

/** Bits a second, and there and back. What a phone has in town, and out of it. */
const CONNECTIONS = {
  '4G': { mbps: 9, latency: 60, cpu: 2 },
  'poor 3G/4G': { mbps: 1.6, latency: 150, cpu: 4 },
} as const

const found: string[] = []
const note = (what: string, ms: number): number => {
  found.push(`${what.padEnd(58)} ${Math.round(ms)} ms`)
  return ms
}

/** From the file arriving to each thing somebody sees. */
async function adding(page: Page, file: { name: string; mimeType: string; buffer: Buffer }, words: string) {
  const picture = file.mimeType.startsWith('image/')
  await page.getByRole('button', { name: /New request/ }).first().click()
  await page.evaluate((wanted) => {
    const seen = { sign: 0, request: 0, words: 0, stuck: 0, steps: 0, from: 0 }
    Object.assign(window, { seen })
    let last = 0
    let bar = ''
    const look = (now: number): void => {
      seen.stuck = Math.max(seen.stuck, now - last)
      last = now
      const since = performance.now() - seen.from
      const progress = document.querySelector('[role="progressbar"]')
      if (seen.sign === 0 && progress !== null) seen.sign = since
      const at = progress?.getAttribute('aria-valuetext') ?? ''
      if (at !== '' && at !== bar) seen.steps += 1
      bar = at
      if (seen.request === 0 && document.querySelector('section[aria-label^="REQ-"]') !== null) seen.request = since
      if (seen.words === 0 && seen.request > 0 && progress === null && (wanted === '' ? seen.steps > 0 : document.querySelector('main')!.innerText.includes(wanted))) seen.words = since
      if (seen.words === 0) requestAnimationFrame(look)
    }
    const begin = (): void => {
      seen.from = last = performance.now()
      requestAnimationFrame(look)
    }
    document.addEventListener('change', begin, { capture: true, once: true })
    // A picture's words are for searching by: what it asks for is offered only by the online reader.
  }, picture ? '' : words)
  await page.getByLabel(picture ? 'Take a photo' : 'Add a PDF or file').setInputFiles(file)
  await page.waitForFunction(() => (window as unknown as { seen: { words: number } }).seen.words > 0, undefined, { timeout: 30_000 }).catch(async () => {
    throw new Error(`never read: ${await page.locator('main').innerText()}`)
  })
  const seen = await page.evaluate(() => (window as unknown as { seen: Record<'sign' | 'request' | 'words' | 'stuck' | 'steps', number> }).seen)
  const number = (await page.getByRole('heading', { name: /^REQ-/ }).innerText()).trim()
  await page.goto(new URL('/requests', page.url()).href)
  await page.getByRole('searchbox').fill(words)
  await page.getByRole('button', { name: new RegExp(`^Pages of ${number}`) }).waitFor()
  await page.getByRole('searchbox').fill('')
  return seen
}

describe.skipIf(!ENABLED)('the long waits', () => {
  let site: Awaited<ReturnType<typeof serveSite>>
  const profile = browserProfile()
  let context: BrowserContext
  let page: Page
  const at = async (rate: number): Promise<void> => {
    await (await context.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate })
  }

  beforeAll(async () => {
    site = await serveSite({ pack: true })
    context = await profile.start()
    page = (await openPage(context, site.origin)).page
    await setUp(page)
  }, 60_000)
  afterAll(async () => {
    console.log(found.join('\n'))
    await context.close()
    profile.forget()
    await site.stop()
  })

  it('opens for the first time, on a phone, within two seconds', async () => {
    for (const [name, { mbps, latency, cpu }] of Object.entries(CONNECTIONS)) {
      if (name !== '4G' && !REPORT) continue
      // Somebody who has never been here: nothing kept, nothing installed.
      // The line is the server's, because the browser's own slowing-down leaves
      // out what the workers fetch, and the database is most of a first visit.
      const slow = await serveSite({ pack: true, line: { mbps, latency } })
      const mine = browserProfile()
      const fresh = await mine.start()
      const first = await fresh.newPage()
      const session = await fresh.newCDPSession(first)
      await session.send('Emulation.setCPUThrottlingRate', { rate: cpu })
      const from = Date.now()
      await first.goto(slow.origin, { waitUntil: 'commit' })
      await first.getByRole('button', { name: 'Get started' }).waitFor({ timeout: 60_000 })
      const took = note(`first visit, ${name}`, Date.now() - from)
      const blank = await first.evaluate(() => performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? Infinity)
      note(`  nothing on the screen until, ${name}`, blank)
      const calls = await first.evaluate(() =>
        (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).map((one) => ({
          name: new URL(one.name).pathname,
          from: Math.round(one.startTime),
          took: Math.round(one.duration),
          size: Math.round(one.encodedBodySize / 1000),
        })),
      )
      const total = calls.reduce((sum, one) => sum + one.size, 0)
      found.push(`  ${calls.length} requests, ${total} kB`)
      if (REPORT) for (const one of calls) found.push(`  ${`${one.name} (${one.size} kB)`.padEnd(56)} ${one.from} ms +${one.took} ms`)
      await fresh.close()
      mine.forget()
      await slow.stop()
      if (!REPORT) {
        expect(took, `first visit, ${name}`).toBeLessThan(2_000)
        expect(blank, 'a blank page').toBeLessThan(1_000)
      }
    }
  }, 120_000)

  it.each(['nothing', 'account'])('fetches under two megabytes on a first visit, with %s set', async (kind) => {
    const built = kind === 'account' ? await serveSite({ pack: true, site: process.env.SITE_ACCOUNT ?? buildForAccount() }) : await serveSite({ pack: true })
    const mine = browserProfile()
    const fresh = await mine.start()
    const first = await fresh.newPage()
    await first.goto(built.origin)
    await first.getByRole('button').first().waitFor()
    const total = (): number => [...built.served.values()].reduce((sum, size) => sum + size, 0)
    const shown = total()
    // Left open: what is fetched behind the screen is on somebody's bill too.
    await first.waitForTimeout(20_000)
    found.push(`first visit, ${kind} set: ${Math.round(shown / 1000)} kB to the first screen, ${Math.round(total() / 1000)} kB once it is quiet`)
    const largest = [...built.served].sort((a, b) => b[1] - a[1]).slice(0, REPORT ? 25 : 5)
    if (REPORT) for (const [path, size] of largest) found.push(`  ${path} ${Math.round(size / 1000)} kB`)
    await fresh.close()
    mine.forget()
    await built.stop()
    if (!REPORT) expect(total(), largest.map(([path, size]) => `${path} ${size}`).join('\n')).toBeLessThan(2_000_000)
  }, 120_000)

  it('shows a camera photo has landed at once, and reads it', async () => {
    const [phone, slower, large] = [
      Buffer.from(await cameraPhoto(page), 'base64'),
      Buffer.from(await cameraPhoto(page, 4000, 3000, ['Our ref: RFQ-71455', '45 bags of cement', 'Deliver to Ikorodu']), 'base64'),
      REPORT ? Buffer.from(await cameraPhoto(page, 8160, 6120, ['Our ref: RFQ-93218', '70 bags of cement', 'Deliver to Yaba']), 'base64') : undefined,
    ]
    await page.goto(`${site.origin}/requests`)
    await page.waitForTimeout(1_000)
    // The engine is started once; what it costs is counted here, once.
    for (const [what, buffer, rate] of [
      ['12 MP photo, first of the day', phone, 1],
      ['12 MP photo, slow phone', slower, SLOW],
      ['50 MP photo, slow phone', large, SLOW],
    ] as const) {
      if (buffer === undefined) continue
      await at(rate)
      const seen = await adding(page, { name: 'IMG_1.jpg', mimeType: 'image/jpeg', buffer }, 'cement')
      note(`${what}: a sign of it`, seen.sign)
      note(`${what}: the request open`, seen.request)
      note(`${what}: its words read`, seen.words)
      note(`${what}: longest freeze`, seen.stuck)
      if (REPORT) continue
      expect(seen.sign, `${what}: a sign of it`).toBeLessThan(200)
      expect(seen.steps, `${what}: the bar never moved`).toBeGreaterThan(3)
      // Turning the picture to text and back on the page took a third of a second.
      expect(seen.stuck, `${what}: the page froze`).toBeLessThan(200)
    }
    await at(1)
  }, 180_000)

  it('takes the words of a PDF without reading its picture', async () => {
    // A browser of its own: the photo before this may still be being read in the other.
    const mine = browserProfile()
    const context = await mine.start()
    const { page } = await openPage(context, site.origin)
    await setUp(page)
    await page.goto(`${site.origin}/requests`)
    const printer = await context.newPage()
    await printer.setContent('<h1>Request for quotation</h1><p>Our ref: RFQ-90211</p><p>40 conveyor rollers, deliver to Ikorodu before Friday.</p>')
    const session = await context.newCDPSession(printer)
    const { data } = await session.send('Page.printToPDF')
    await printer.close()
    const asked: string[] = []
    page.on('request', (request) => asked.push(request.url()))
    const seen = await adding(page, { name: 'rfq.pdf', mimeType: 'application/pdf', buffer: Buffer.from(data, 'base64') }, 'Ikorodu')
    note('typed PDF: its words found', seen.words)
    await context.close()
    mine.forget()
    if (REPORT) return
    expect(seen.words).toBeLessThan(1_000)
    expect(asked.filter((url) => /tesseract|\/api\/read/.test(url)), 'a typed PDF was sent to a reader').toEqual([])
  }, 60_000)
})
