/**
 * SIKKY'S PAPER, MEASURED. The letterhead is where it is on theirs, everything
 * stands clear of the column, and however many goods there are nothing runs off
 * the foot of the page.
 */
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

import { chromium, type Browser, type Page } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { ENABLED } from './walk'
import { launchOptions } from '../sweeps/serve'

type Type = 'quotation' | 'invoice' | 'receipt' | 'waybill'
const { paper } = (await import(join(process.cwd(), 'tools/browser/sikky.sample.tsx'))) as { readonly paper: (type: Type, count: number) => string[] }

const KEEP = process.env['KEEP_SHOTS']

describe.skipIf(!ENABLED)('Sikky on paper', () => {
  let browser: Browser
  let page: Page
  beforeAll(async () => {
    const assets = join(process.cwd(), 'dist/assets')
    const css = readdirSync(assets).filter((file) => file.endsWith('.css')).map((file) => readFileSync(join(assets, file), 'utf8')).join('\n')
    browser = await chromium.launch(launchOptions())
    page = await browser.newPage({ viewport: { width: 794, height: 1123 } })
    await page.setContent(`<!doctype html><style>${css}</style><style>body{margin:0}</style><main></main>`)
  }, 60_000)
  afterAll(() => browser?.close())

  const show = async (html: string) => {
    await page.locator('main').evaluate((main, inside) => void (main.innerHTML = inside), html)
    await page.evaluate(() => document.fonts.ready)
  }

  it.each(['quotation', 'invoice', 'receipt', 'waybill'] as const)('keeps every %s of 1 to 30 lines on its pages', async (type) => {
    for (const count of [1, 2, 4, 6, 8, 9, 10, 13, 14, 15, 22, 30]) {
      const sheets = paper(type, count)
      for (const [at, html] of sheets.entries()) {
        await show(html)
        const { lowest, leftmost, foot, column } = await page.evaluate(() => {
          const sheet = document.querySelector('article')!.getBoundingClientRect()
          const inside = [...document.querySelectorAll('article p, article td, article h2, article dd')].filter((each) => each.closest('.opacity-0') === null && each.textContent !== '')
          const boxes = inside.map((each) => each.getBoundingClientRect())
          return {
            lowest: Math.max(...boxes.map(({ bottom }) => bottom)),
            leftmost: Math.min(...boxes.map(({ left }) => left)),
            foot: sheet.bottom,
            column: document.querySelector('[data-spine]')!.getBoundingClientRect().right,
          }
        })
        expect(lowest, `${type}, ${count} lines, page ${at + 1}`).toBeLessThanOrEqual(foot - 8)
        expect(leftmost).toBeGreaterThan(column)
        if (KEEP !== undefined && at === 0 && count === 4) await page.screenshot({ path: join(KEEP, `sikky-${type}.png`) })
      }
      expect(sheets.length).toBeGreaterThan(0)
    }
  })

  it('has both signatures inside the margins', async () => {
    await show(paper('waybill', 3)[0] ?? '')
    const [ours, theirs, head] = await Promise.all(['[data-signs=ours]', '[data-signs=theirs]', 'article table'].map((each) => page.locator(each).boundingBox()))
    expect(ours?.x).toBeCloseTo(head?.x ?? 0, 0)
    expect((theirs?.x ?? 0) + (theirs?.width ?? 0)).toBeLessThanOrEqual((head?.x ?? 0) + (head?.width ?? 0))
    expect(theirs?.x).toBeGreaterThan((ours?.x ?? 0) + (ours?.width ?? 0))
  })

  it('keeps an ordinary bill or waybill to one sheet', () => {
    expect([paper('invoice', 5), paper('receipt', 8), paper('waybill', 14)].map((sheets) => sheets.length)).toEqual([1, 1, 1])
  })

  it('stands where it does on their own paper', async () => {
    await show(paper('quotation', 3)[0] ?? '')
    const at = (selector: string) => page.locator(selector).first().evaluate((node) => {
      const { left, top } = node.getBoundingClientRect()
      return [left / 794, top / 1123]
    })
    const close = (found: number[], wanted: number[]) => found.forEach((value, index) => expect(Math.abs(value - (wanted[index] ?? 0)), `${found}`).toBeLessThan(0.02))
    close(await at('[data-spine]'), [0.044, 0.022])
    close(await at('[data-dates]'), [0.19, 0.24])
    close(await at('[data-addressed]'), [0.19, 0.27])
    // Where it stood before the two lines under it were taken out.
    close(await at('[data-signature]'), [0.82, 0.876])
    // In its own type, on a machine that has not got it.
    expect(await page.evaluate(() => document.fonts.check('16px "DocFlow Letter"') && [...document.fonts].some((face) => face.family.includes('DocFlow Letter') && face.status === 'loaded'))).toBe(true)
  })
})
