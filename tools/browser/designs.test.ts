/**
 * THE SIXTEEN DESIGNS, MEASURED ON PAPER.
 *
 * Whether things line up is only true once a browser has laid them out, and
 * every fault here had passed the tests that read the markup.
 */
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

import { chromium, type Browser, type Page } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { ENABLED } from './walk'
import { launchOptions } from '../sweeps/serve'

interface Design {
  readonly name: string
  readonly style: string
  readonly html: string
}

/* By its path: it is typed with the app it draws, not with the tools. */
const { DESIGNS, BARE } = (await import(join(process.cwd(), 'tools/browser/designs.sample.tsx'))) as {
  readonly DESIGNS: readonly Design[]
  readonly BARE: readonly Design[]
}

describe.skipIf(!ENABLED)('the sixteen designs on paper', () => {
  let browser: Browser
  let page: Page

  beforeAll(async () => {
    const assets = join(process.cwd(), 'dist/assets')
    const css = readdirSync(assets)
      .filter((file) => file.endsWith('.css'))
      .map((file) => readFileSync(join(assets, file), 'utf8'))
      .join('\n')
    browser = await chromium.launch(launchOptions())
    page = await browser.newPage({ viewport: { width: 794, height: 1123 } })
    await page.setContent(`<style>${css}</style><style>body{margin:0}</style><main></main>`)
  }, 60_000)

  afterAll(() => browser?.close())

  const show = (design: Design) =>
    page.locator('main').evaluate((main, html) => {
      main.innerHTML = html
    }, design.html)

  /** The printed edges of the words in the first match, not of their box. */
  const words = (selector: string) =>
    page.locator(selector).first().evaluate((node) => {
      const range = document.createRange()
      range.selectNodeContents(node)
      const { left, right, top, bottom } = range.getBoundingClientRect()
      return { left, right, top, bottom, middle: (left + right) / 2 }
    })

  const cases = DESIGNS.map((design) => [design.name, design] as const)
  const only = (...styles: string[]) => cases.filter(([, t]) => styles.includes(t.style))

  // Sikky's two signatures stand where theirs do: `sikky.test.ts`.
  it.each(cases.filter(([name]) => name !== 'Sikky'))('%s ends the signature on the right margin', async (_name, design) => {
    await show(design)
    const margin = (await page.locator('table').boundingBox())!
    for (const line of ['p:first-of-type', '[data-signer-business]']) {
      expect((await words(`[data-signature] ${line}`)).right).toBeCloseTo(margin.x + margin.width, 0)
    }
  })

  /** A cut-away corner is not there to be hit, so a word under one is not either. */
  it.each([...cases.map(([name, design]) => [name, 'long', design] as const), ...BARE.map((design) => [design.name, 'bare', design] as const)])(
    '%s shows all of its title and its number (%s)',
    async (_name, _kind, design) => {
      await show(design)
      const hidden = await page.evaluate(() => {
        const seen = (words: string, inside: string): boolean => {
          const node = [...document.querySelectorAll(`article ${inside} *`)].find((each) => each.children.length === 0 && each.textContent?.trim().toLowerCase() === words)
          if (node === undefined) return false
          const range = document.createRange()
          range.selectNodeContents(node)
          const { left, right, top, bottom } = range.getBoundingClientRect()
          const at = (x: number, y: number): boolean => {
            const hit = document.elementFromPoint(x, y)
            return hit !== null && node.contains(hit)
          }
          return [left + 1, right - 1].every((x) => [top + 1, bottom - 2].every((y) => at(x, y)))
        }
        return ['invoice', 'inv-0042'].filter((words) => !seen(words, ''))
      })
      expect(hidden).toEqual([])
    },
  )

  it.each(only('gradient', 'diagonal'))('%s runs to the edge of the paper', async (_name, design) => {
    await show(design)
    const paper = (await page.locator('article').boundingBox())!
    const band = (await page.locator('[data-band]').boundingBox())!
    expect(band.x).toBeLessThanOrEqual(paper.x)
    expect(band.y).toBeLessThanOrEqual(paper.y)
    expect(band.x + band.width).toBeGreaterThanOrEqual(paper.x + paper.width)
    // And its words are still on the margin everything else is on.
    const margin = (await page.locator('table').boundingBox())!
    expect((await words('[data-band] h2')).right).toBeLessThanOrEqual(margin.x + margin.width + 1)
  })

  it('Aurora prints its amount where white can be read', async () => {
    await show(DESIGNS.find((t) => t.style === 'gradient')!)
    const { right, top } = await words('[data-headline] p:last-of-type')
    const shot = await page.screenshot({ clip: { x: right + 2, y: top + 8, width: 1, height: 1 } })
    const [r, g, b] = await page.evaluate(async (png) => {
      const image = new Image()
      image.src = `data:image/png;base64,${png}`
      await image.decode()
      const pen = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d')!
      pen.drawImage(image, 0, 0)
      return [...pen.getImageData(0, 0, 1, 1).data]
    }, shot.toString('base64'))
    const light = [r!, g!, b!].map((c) => c / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    const luminance = 0.2126 * light[0]! + 0.7152 * light[1]! + 0.0722 * light[2]!
    expect(1.05 / (luminance + 0.05)).toBeGreaterThan(4.5)
  })

  it.each(only('arch', 'frame'))('%s centres the word over the amount', async (_name, design) => {
    await show(design)
    const table = (await page.locator('table').boundingBox())!
    for (const line of ['first', 'last']) {
      const { middle } = await words(`[data-headline] p:${line}-of-type`)
      expect(Math.abs(middle - (table.x + table.width / 2))).toBeLessThan(2)
    }
  })

  it.each(only('flourish'))('%s puts the amount on the margin', async (_name, design) => {
    await show(design)
    const table = (await page.locator('table').boundingBox())!
    expect(Math.abs((await words('[data-headline] p:last-of-type')).right - table.x - table.width)).toBeLessThan(2)
  })

  it.each(only('badge'))('%s keeps a long name out of the circle', async (_name, design) => {
    await show(design)
    const disc = (await page.locator('header .rounded-full').boundingBox())!
    expect((await words('header p')).right).toBeLessThan(disc.x)
  })
})
