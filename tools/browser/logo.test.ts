/** A logo made in the finished site, kept, and still there tomorrow (§O). */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { BrowserContext, Page } from 'playwright'

import { serveSite } from './site'
import { ENABLED, browserProfile, openPage, setUp } from './walk'

describe.skipIf(!ENABLED)('making a logo, in the browser', () => {
  const profile = browserProfile()
  let context: BrowserContext
  let page: Page
  let origin: string
  let stop: () => Promise<void>
  let complaints: string[]
  const button = (name: string | RegExp) => page.getByRole('button', { name })
  const looks = async (name: string) => {
    if (process.env.LOOK !== undefined) await page.screenshot({ path: `${process.env.LOOK}/${name}.png` })
  }

  beforeAll(async () => {
    ;({ origin, stop } = await serveSite())
    context = await profile.start()
    ;({ page, complaints } = await openPage(context, origin))
    await setUp(page)
  }, 60_000)
  afterAll(async () => {
    await context.close()
    await stop()
    profile.forget()
  })

  it('draws different ideas, with nothing behind them, and uses the chosen one', async () => {
    await page.goto(`${origin}/settings/company`)
    await button('Create a logo').click()
    await page.getByLabel('What the business does').fill('We sell and repair generators and inverters')
    await button('Show me ideas').click()
    await button('More ideas').click()
    await page.waitForFunction(() => document.querySelectorAll('[role=dialog] li img').length === 8)
    await looks('logo-ideas')

    const drawn = await page.evaluate(async () => {
      const pictures = [...document.querySelectorAll<HTMLImageElement>('[role=dialog] li img')]
      return Promise.all(
        pictures.map(async (picture) => {
          await picture.decode()
          const canvas = document.createElement('canvas')
          canvas.width = picture.naturalWidth
          canvas.height = picture.naturalHeight
          const brush = canvas.getContext('2d')!
          brush.drawImage(picture, 0, 0)
          const { data } = brush.getImageData(0, 0, canvas.width, canvas.height)
          let inked = 0
          for (let at = 3; at < data.length; at += 4) if (data[at]! > 200) inked += 1
          return { url: picture.src, long: Math.max(canvas.width, canvas.height), inked: inked / (data.length / 4) }
        }),
      )
    })
    expect(new Set(drawn.map(({ url }) => url)).size).toBe(8)
    for (const { long, inked } of drawn) {
      expect(long).toBe(512)
      // Neither an empty picture nor a square of ink.
      expect(inked).toBeGreaterThan(0.03)
      expect(inked).toBeLessThan(0.9)
    }

    await button('Idea 2').click()
    await looks('logo-chosen')
    await button('Use this logo').click()
    await page.getByRole('dialog').waitFor({ state: 'detached' })
    await page.reload()
    await page.goto(`${origin}/`)
    await page.waitForFunction((url) => [...document.images].some((image) => image.src === url), drawn[1]!.url)
    await looks('logo-home')
    // A tall one was cut off at the bottom.
    const fits = await page.evaluate((url) => {
      const picture = [...document.images].find((image) => image.src === url)!
      return picture.getBoundingClientRect().bottom <= picture.parentElement!.getBoundingClientRect().bottom
    }, drawn[1]!.url)
    expect(fits).toBe(true)
    expect(complaints).toEqual([])
  }, 60_000)
})
