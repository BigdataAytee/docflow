/// <reference lib="dom" />
/**
 * HOW LONG A PERSON WAITS, on the finished site with a year of records in it.
 *
 * Measured from the press to the frame that shows the answer, so what is
 * counted is what somebody sees. `SPEED=report` prints everything, at this
 * machine's speed and at a quarter of it, and holds nothing to a budget; the
 * suite holds the budgets at this machine's speed, where a number is steady
 * enough to fail on.
 */
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type { BrowserContext, Page } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { yearOfRecords } from '../perf/records'
import { serveSite } from './site'
import { ENABLED, browserProfile, openPage } from './walk'

const REPORT = process.env.SPEED === 'report'
const FIXTURE = join(process.cwd(), 'tools/browser/fixtures/rfq-forklift.png')

/** What a screen shows once it is really there. */
const SCREENS: readonly [path: string, shows: string][] = [
  ['/requests', 'button[aria-label^="Pages of REQ-0300"]'],
  ['/requests/req_299', 'section[aria-label="REQ-0300"]'],
  ['/list/invoice', 'main h1'],
  ['/customers', 'main li, main h1, main h2'],
  ['/deliveries', 'main li'],
  ['/jobs', 'main li'],
  // On the first of a month nothing has come in yet, and it says so.
  ['/received', 'main li, main p'],
  ['/customers/cus_1', 'main h1, main h2, main dl, main button'],
  ['/doc/doc_596', '[data-action-bar]'],
  ['/analytics', 'main h1, main h2, main svg'],
  ['/settings', 'main h1, main h2, main li'],
  ['/', 'input[type="search"]'],
]

/** In the page: go there, and say how long until a frame has it on. */
const opening = (page: Page, path: string, shows: string): Promise<number> =>
  page.evaluate(
    async ([to, wanted]) => {
      // The page being left may have the same things on it.
      for (const old of document.querySelectorAll(wanted!)) old.setAttribute('data-old', '')
      const fresh = wanted!.split(', ').map((one) => `${one}:not([data-old])`).join(', ')
      const from = performance.now()
      history.pushState({}, '', to)
      dispatchEvent(new PopStateEvent('popstate', { state: {} }))
      while (document.querySelector(fresh) === null) {
        if (performance.now() - from > 20_000) throw new Error(`${to} never showed ${wanted}`)
        await new Promise((next) => requestAnimationFrame(next))
      }
      // The frame after this one is the one somebody sees.
      await new Promise((next) => requestAnimationFrame(() => setTimeout(next)))
      return performance.now() - from
    },
    [path, shows] as const,
  )

/** Letter by letter: how long each held the page up, and when the answer stood still. */
const typing = (page: Page, box: string, word: string): Promise<{ key: number; answer: number; rows: number }> =>
  page.evaluate(
    async ([selector, letters]) => {
      const field = document.querySelector<HTMLInputElement>(selector!)!
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      let changed = 0
      const watch = new MutationObserver(() => (changed = performance.now()))
      watch.observe(document.body, { childList: true, subtree: true, characterData: true })
      let key = 0
      let answer = 0
      for (let at = 1; at <= letters!.length; at += 1) {
        const from = performance.now()
        changed = from
        set.call(field, letters!.slice(0, at))
        field.dispatchEvent(new Event('input', { bubbles: true }))
        await new Promise((next) => requestAnimationFrame(() => setTimeout(next)))
        key = Math.max(key, performance.now() - from)
        await new Promise((next) => setTimeout(next, 350))
        answer = Math.max(answer, changed - from)
      }
      const rows = document.querySelectorAll('button[aria-label^="Pages of REQ-"]').length
      watch.disconnect()
      set.call(field, '')
      field.dispatchEvent(new Event('input', { bubbles: true }))
      return { key, answer, rows }
    },
    [box, word] as const,
  )

/** One detail changed, until the screen shows it as saved. */
const saving = async (page: Page): Promise<number> => {
  const place = `Yard ${Math.round(performance.now())}`
  await page.getByRole('button', { name: /^Deliver to/ }).click()
  await page.getByLabel('Deliver to').fill(place)
  return page.evaluate(async (wanted) => {
    const from = performance.now()
    ;(document.activeElement as HTMLElement).blur()
    while (![...document.querySelectorAll('main button')].some((one) => one.textContent?.includes(wanted))) {
      if (performance.now() - from > 20_000) throw new Error('never saved')
      await new Promise((next) => requestAnimationFrame(next))
    }
    return performance.now() - from
  }, place)
}

/**
 * Two seconds of flicking: the longest the app held the page, and the longest a
 * frame took to come. Only the first is held to a budget. The second is mostly
 * painting, which a phone does on its graphics chip and a test machine, having
 * none, does by hand: traced, frames of 126 ms had no work of ours over 12.
 */
const scrolling = (page: Page): Promise<{ held: number; worst: number; late: number }> =>
  page.evaluate(async () => {
    let held = 0
    const watch = new PerformanceObserver((list) => {
      for (const { duration } of list.getEntries()) held = Math.max(held, duration)
    })
    watch.observe({ entryTypes: ['longtask'] })
    let worst = 0
    let late = 0
    let last = performance.now()
    const from = last
    while (last - from < 2_000) {
      window.scrollBy(0, 160)
      const now = await new Promise<number>((next) => requestAnimationFrame(() => next(performance.now())))
      worst = Math.max(worst, now - last)
      if (now - last > 50) late += 1
      last = now
    }
    window.scrollTo(0, 0)
    await new Promise((next) => setTimeout(next, 100))
    watch.disconnect()
    // Under 50 is not reported at all.
    return { held, worst, late }
  })

describe.skipIf(!ENABLED)('how long a person waits', () => {
  let site: Awaited<ReturnType<typeof serveSite>>
  const profile = browserProfile()
  let context: BrowserContext
  let page: Page
  const found: Record<string, string> = {}

  const slow = async (rate: number): Promise<void> => {
    const session = await context.newCDPSession(page)
    await session.send('Emulation.setCPUThrottlingRate', { rate })
  }

  beforeAll(async () => {
    site = await serveSite()
    context = await profile.start()
    page = (await openPage(context, site.origin)).page
    const [picture, thumb] = await page.evaluate(async (from) => {
      const image = new Image()
      image.src = from
      await image.decode()
      return [1080, 360].map((width) => {
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = Math.round((width * 4) / 3)
        const pen = canvas.getContext('2d')!
        pen.fillStyle = 'white'
        pen.fillRect(0, 0, canvas.width, canvas.height)
        pen.drawImage(image, 0, 0, width, (width * image.height) / image.width)
        return canvas.toDataURL('image/jpeg', 0.7)
      })
    }, `data:image/png;base64,${readFileSync(FIXTURE).toString('base64')}`)
    const file = join(mkdtempSync(join(tmpdir(), 'docflow-year-')), 'year.json')
    writeFileSync(file, yearOfRecords(Buffer.from(picture!.split(',')[1]!, 'base64'), thumb!))
    const from = Date.now()
    const chooser = page.waitForEvent('filechooser')
    await page.getByRole('button', { name: 'Put a backup back' }).click()
    await (await chooser).setFiles(file)
    await page.getByRole('button', { name: 'Put it back' }).click({ timeout: 60_000 })
    await page.getByRole('searchbox').waitFor({ timeout: 45_000 }).catch(async (cause: unknown) => {
      await page.screenshot({ path: '/tmp/sp.png' })
      throw new Error(`${String(cause)}\n${await page.locator('body').innerText()}`)
    })
    note('put a year of records back', Date.now() - from)
  }, 120_000)

  afterAll(async () => {
    console.log(Object.entries(found).map(([what, took]) => `${what.padEnd(44)} ${took}`).join('\n'))
    await context.close()
    profile.forget()
    await site.stop()
  })

  function note(what: string, ms: number): number {
    found[what] = `${Math.round(ms)} ms`
    return ms
  }

  const walk = async (rate: number): Promise<Record<string, number>> => {
    const at = rate === 1 ? '' : ` (${rate}x slower)`
    const all: Record<string, number> = {}
    const keep = (what: string, ms: number): void => {
      all[what] = note(what + at, ms)
    }
    await slow(1)
    await page.goto('about:blank')
    await slow(rate)
    const from = Date.now()
    await page.goto(site.origin)
    await page.getByRole('searchbox').waitFor({ timeout: 60_000 })
    keep('start to Home', Date.now() - from)
    await page.waitForTimeout(1_500)
    for (const [path, shows] of SCREENS) {
      // Twice, and the first is the one that counts: nobody warms a screen up.
      keep(`open ${path}`, await opening(page, path, shows))
      await page.waitForTimeout(150)
    }
    for (const path of ['/requests', '/list/invoice', '/customers']) {
      await opening(page, path, SCREENS.find(([one]) => one === path)![1])
      const { held, worst, late } = await scrolling(page)
      keep(`scroll ${path}, held`, held)
      found[`scroll ${path}, held${at}`] += `; longest frame ${Math.round(worst)} ms, ${late} over 50`
    }
    for (const [path, word] of [['/requests', 'P104321'], ['/', 'P104321']] as const) {
      await opening(page, path, 'input[type="search"]')
      const { key, answer, rows } = await typing(page, 'input[type="search"]', word)
      // Quick to find nothing is not quick.
      if (path === '/requests') expect(rows, `rows for ${word}`).toBe(1)
      keep(`search ${path}, longest key`, key)
      keep(`search ${path}, answer`, answer)
    }
    await opening(page, '/requests/req_299', 'section[aria-label="REQ-0300"]')
    keep('save a change to a request', await saving(page))
    await opening(page, '/doc/doc_596', '[data-action-bar]')
    for (const again of ['', ', again']) {
      await page.getByRole('button', { name: /^(Share|Send)/ }).first().click()
      const save = page.getByRole('button', { name: 'Save the PDF' })
      await save.waitFor()
      const pressed = Date.now()
      const saved = page.waitForEvent('download')
      await save.click()
      await saved
      keep(`make a PDF${again}`, Date.now() - pressed)
      await page.keyboard.press('Escape')
      await save.waitFor({ state: 'detached' }).catch(() => undefined)
    }
    await page.waitForTimeout(500)
    const heap = await page.evaluate(() => (performance as unknown as { memory: { usedJSHeapSize: number } }).memory.usedJSHeapSize)
    if (rate === 1) found['memory held by the page'] = `${Math.round(heap / 1_000_000)} MB`
    return all
  }

  it('opens, scrolls and searches within its budgets', async () => {
    const took = await walk(1)
    if (REPORT) {
      await walk(4)
      await slow(1)
      return
    }
    for (const [what, ms] of Object.entries(took)) {
      const budget = /^(?:open|save)/.test(what) ? 200 : what.startsWith('search') ? 100 : what.startsWith('scroll') ? 100 : 2_000
      expect.soft(ms, what).toBeLessThan(budget)
    }
  }, 240_000)

  /** Part of it to open quickly, all of it to be true. */
  it('draws a long list as it is reached, down to the last row', async () => {
    await page.goto(`${site.origin}/requests`)
    const rows = page.getByRole('button', { name: /^Pages of REQ-/ })
    await rows.first().waitFor()
    await page.waitForTimeout(300)
    expect(await rows.count()).toBeLessThan(120)
    for (const until = Date.now() + 15_000; Date.now() < until && (await rows.count()) < 300; ) {
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
      await page.waitForTimeout(50)
    }
    expect(await rows.count()).toBe(300)
    await page.getByRole('button', { name: /^Pages of REQ-0001/ }).scrollIntoViewIfNeeded()
  })

  it('shows a dropped picture at once, and stays awake while it reads', async () => {
    await page.goto(`${site.origin}/requests`)
    await page.getByRole('searchbox').waitFor()
    await page.waitForTimeout(1_500)
    // A screenshot off a big screen: four thousand across.
    const { shown, drawn, read, stuck, late, steps } = await page.evaluate(async (from) => {
      const image = new Image()
      image.src = from
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = 4_000
      canvas.height = Math.round((4_000 * image.height) / image.width)
      canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
      const blob = await new Promise<Blob>((done) => canvas.toBlob((made) => done(made!), 'image/png'))
      const data = new DataTransfer()
      data.items.add(new File([blob], 'screen.png', { type: 'image/png' }))
      const start = performance.now()
      let [shown, drawn, read, stuck, late, last] = [0, 0, 0, 0, 0, start]
      const steps: number[] = []
      document.body.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }))
      while (read === 0 && last - start < 60_000) {
        const now = await new Promise<number>((next) => requestAnimationFrame(() => next(performance.now())))
        stuck = Math.max(stuck, now - last)
        if (now - last > 50) late += 1
        last = now
        const there = document.querySelector('section[aria-label="REQ-0301"]')
        if (shown === 0 && there !== null) shown = now - start
        const image = there?.querySelector('img')
        if (drawn === 0 && image != null && image.complete && image.naturalWidth > 0) drawn = now - start
        const bar = Number(there?.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow') ?? 0)
        if (bar > (steps.at(-1) ?? 0)) steps.push(bar)
        if (there !== null && there.querySelector('[role="progressbar"]') === null && document.body.innerText.includes('Flour Mills')) read = now - start
      }
      return { shown, drawn, read, stuck, late, steps }
    }, `data:image/png;base64,${readFileSync(FIXTURE).toString('base64')}`)
    note('drop a 4000px picture: request on screen', shown)
    note('drop a 4000px picture: picture on it', drawn)
    note('drop a 4000px picture: words read', read)
    found['steps the bar showed'] = steps.join(' ')
    note('longest the page was stuck meanwhile', stuck)
    found['longest the page was stuck meanwhile'] += `, ${late} over 50 ms`
    if (REPORT) return
    expect(shown).toBeGreaterThan(0)
    expect(shown).toBeLessThan(200)
    expect(steps.length, 'the bar never moved').toBeGreaterThan(3)
    expect(stuck, 'the page stood still').toBeLessThan(200)
  }, 90_000)
})
