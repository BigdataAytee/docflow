/// <reference lib="dom" />
/// <reference lib="dom.iterable" />
/**
 * NO DEAD BUTTONS (CLAUDE.md, "Guards").
 *
 * Presses every control on every screen, and every control that a press
 * brings up, in a real browser over an app with records in it. A press has to
 * change something: the page, the address, a file, another app. One that
 * changes nothing is a button somebody will press twice and then give up on.
 *
 * What passes without changing: the choice already chosen, the page already
 * open. A control that is switched off cannot be pressed; whether it should
 * be shown at all is the rule's other half, and no machine can judge it.
 *
 *   npm run test:buttons
 */

import { existsSync } from 'node:fs'

import { type Browser, type Page, chromium } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { SETTINGS_PANELS, settingsPath } from '../../src/app/paths'
import { BUILD, launchOptions, serve } from '../sweeps/serve'

const SCREENS = [
  '/',
  '/list/invoice',
  '/list/quotation',
  '/list/receipt',
  '/list/waybill',
  '/customers',
  '/customers/cu_1',
  '/customers/cu_1/statement/NGN',
  '/requests',
  '/requests/req_1',
  '/analytics',
  '/settings',
  ...SETTINGS_PANELS.map(settingsPath),
  '/new/invoice',
  '/new/quotation',
  '/new/receipt',
  '/new/waybill',
  '/doc/invoice_1',
  '/doc/invoice_2',
  '/doc/quotation_1',
  '/doc/receipt_1',
  '/doc/waybill_1',
  '/doc/waybill_2',
]

const CONTROLS =
  'button,a[href],[role=button],[role=switch],[role=tab],summary,input[type=checkbox],input[type=radio]'
const AT_ONCE = 4

interface Control {
  readonly index: number
  readonly key: string
  /** Already chosen, or the page already open: pressing it is meant to do nothing. */
  readonly chosen: boolean
}
interface Dead {
  readonly screen: string
  readonly press: string
  readonly why: string
}

/** What leaves the page counts too: a file, a share, another site. */
const LISTEN = (): void => {
  const seen = window as unknown as { effects: number }
  seen.effects = 0
  const count = () => {
    seen.effects += 1
  }
  window.open = () => {
    count()
    return null
  }
  Object.defineProperty(navigator, 'share', { value: async () => count() })
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: async () => count(), readText: async () => (count(), '') },
  })
  const open = HTMLInputElement.prototype.click
  HTMLInputElement.prototype.click = function click() {
    if (this.type === 'file') count()
    open.call(this)
  }
  const scroll = Element.prototype.scrollIntoView
  Element.prototype.scrollIntoView = function into(...how) {
    count()
    scroll.apply(this, how)
  }
  addEventListener(
    'click',
    (event) => {
      const link = (event.target as Element).closest?.('a')
      if (link == null || link.href === '') return
      if (link.download !== '') count()
      else if (!link.href.startsWith(location.origin)) {
        count()
        event.preventDefault()
      }
    },
    true,
  )
}

const LOOK = (): string =>
  [
    document.body.innerHTML,
    location.href,
    ...[...document.querySelectorAll('input,textarea,select')].map((field) => {
      const { value, checked } = field as HTMLInputElement
      return `${value}${checked}`
    }),
    document.documentElement.className,
    document.documentElement.dir,
    (window as unknown as { effects: number }).effects,
  ].join('|')

const controlsOn = (page: Page): Promise<Control[]> =>
  page.$$eval(CONTROLS, (found) =>
    found.flatMap((element, index) => {
      const box = element as HTMLButtonElement
      if (box.disabled || box.offsetWidth === 0 || box.offsetHeight === 0) return []
      const name = (element.getAttribute('aria-label') ?? element.textContent ?? '')
        .trim()
        .replace(/\s+/g, ' ')
      return [
        {
          index,
          key: `${element.tagName.toLowerCase()} "${name.slice(0, 60)}"`,
          chosen:
            element.hasAttribute('aria-current') ||
            element.matches('[aria-pressed=true],[aria-checked=true],[aria-selected=true]') ||
            element.matches('input[type=radio]:checked'),
        },
      ]
    }),
  )

/** A screen is ready once it has stopped changing. */
async function settle(page: Page): Promise<void> {
  let before = await page.evaluate(LOOK)
  for (let quiet = 0, tries = 0; quiet < 2 && tries < 40; tries += 1) {
    await page.waitForTimeout(60)
    const now = await page.evaluate(LOOK)
    quiet = now === before ? quiet + 1 : 0
    before = now
  }
}

describe.skipIf(process.env.BROWSER !== '1' || !existsSync(BUILD))('No dead buttons', () => {
  let server: Awaited<ReturnType<typeof serve>>
  let browser: Browser

  beforeAll(async () => {
    server = await serve(BUILD)
    browser = await chromium.launch(launchOptions())
  })
  afterAll(async () => {
    await browser.close()
    await server.close()
  })

  it('every control on every screen does something', async () => {
    const dead: Dead[] = []
    let pressed = 0
    const waiting = [...SCREENS]

    /** A visitor of its own each time: some choices are remembered. */
    const open = async (path: string) => {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
      await context.addInitScript(LISTEN)
      const page = await context.newPage()
      page.on('pageerror', (error) => dead.push({ screen: path, press: '', why: error.message }))
      page.on('dialog', (dialog) => void dialog.dismiss())
      await page.goto(server.origin + path)
      await page.locator(CONTROLS).first().waitFor()
      await settle(page)
      return page
    }

    const press = async (page: Page, control: Control): Promise<string | null> => {
      const before = await page.evaluate(LOOK)
      // By name: a list that has grown a row moves every control after it.
      const find = async () => (await controlsOn(page)).find((row) => row.key === control.key)
      let now = await find()
      for (let wait = 0; now === undefined && wait < 50; wait += 1) {
        await page.waitForTimeout(100)
        now = await find()
      }
      const target = (await page.$$(CONTROLS))[now?.index ?? -1]
      if (target === undefined) return 'was not there the second time'
      try {
        await target.click({ timeout: 3_000 })
      } catch (cause) {
        return `could not be pressed: ${String(cause).split('\n').filter((line) => /intercept|visible|outside|Timeout/.test(line)).slice(0, 3).join(' ')}`
      }
      for (let wait = 0; wait < 15; wait += 1) {
        if ((await page.evaluate(LOOK).catch(() => 'left')) !== before) return null
        await page.waitForTimeout(60)
      }
      return 'changed nothing'
    }

    const walk = async () => {
      for (let path = waiting.shift(); path !== undefined; path = waiting.shift()) {
        const first = await open(path)
        const start = first.url()
        const controls = await controlsOn(first)
        await first.context().close()
        const done = new Set<string>()

        for (const control of controls) {
          if (control.chosen || done.has(control.key)) continue
          done.add(control.key)
          const page = await open(path)
          const why = await press(page, control)
          pressed += 1
          if (why !== null) dead.push({ screen: path, press: control.key, why })

          // What the press brought up on this same screen: sheets, forms.
          await settle(page)
          const raised = why === null && page.url() === start ? await controlsOn(page) : []
          await page.context().close()
          for (const second of raised) {
            if (second.chosen || done.has(second.key)) continue
            if (controls.some((row) => row.key === second.key)) continue
            done.add(second.key)
            const again = await open(path)
            await press(again, control)
            await settle(again)
            const result = await press(again, second)
            pressed += 1
            if (result !== null) {
              dead.push({ screen: path, press: `${control.key} → ${second.key}`, why: result })
            }
            await again.context().close()
          }
        }
      }
    }

    await Promise.all(Array.from({ length: AT_ONCE }, walk))
    // A walk that found nothing to press has proved nothing.
    expect(pressed).toBeGreaterThan(250)
    expect(dead.map((row) => `${row.screen}  ${row.press}  ${row.why}`)).toEqual([])
  }, 900_000)
})
