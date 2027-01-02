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
  '/deliveries',
  '/jobs',
  '/jobs?show=due',
  '/received',
  '/list/invoice?show=owing',
  '/customers/cu_1',
  '/customers/cu_1/statement/NGN',
  '/requests',
  '/requests/req_1',
  '/requests/req_3',
  '/requests?tab=po',
  '/requests/req_4',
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
const DEEP = 3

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
      // What is folded away in a closed list has a size, and nobody can press it until that is opened.
      if (box.disabled || box.offsetWidth === 0 || box.offsetHeight === 0 || !box.checkVisibility()) return []
      const name = (element.getAttribute('aria-label') ?? element.textContent ?? '')
        .trim()
        .replace(/\s+/g, ' ')
        // A new reference ends in this device's own letters, and each visit is a new device.
        .replace(/\b([A-Z]+-\d+)-[0-9A-Z]{2}\b/g, '$1')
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

  /** Three buttons and More (Rule #1): the count a person sees, not the one in the code. */
  it('a document offers at most four buttons, all of them live, none twice', async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
    const documents = SCREENS.filter((path) => path.startsWith('/doc/'))
    expect(documents.length).toBeGreaterThan(4)
    for (const path of documents) {
      await page.goto(server.origin + path)
      await page.locator('[data-action-bar]').waitFor()
      await settle(page)
      const all = await page.$$eval('main button', (found) =>
        found.map((one) => ({
          name: one.getAttribute('aria-label') ?? one.textContent ?? '',
          off: (one as HTMLButtonElement).disabled,
          bar: one.closest('[data-action-bar]') !== null,
          low: one.getBoundingClientRect().bottom,
        })),
      )
      const bar = all.filter((one) => one.bar)
      expect(bar.length, path).toBeGreaterThan(0)
      expect(bar.length, path).toBeLessThanOrEqual(4)
      expect(all.filter((one) => one.off).map((one) => one.name), path).toEqual([])
      const beside = all.filter((one) => !one.bar).map((one) => one.name)
      expect(bar.map((one) => one.name).filter((name) => beside.includes(name)), path).toEqual([])
      expect(Math.max(...bar.map((one) => one.low)), `${path}: in reach without scrolling`).toBeLessThan(844)
    }
    await page.close()
  }, 60_000)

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
        // Long enough for a machine that is busy with the other suites too.
        await target.click({ timeout: 10_000 })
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
        const onArrival = await controlsOn(first)
        await first.context().close()
        const done = new Set<string>()

        /*
         * Everything `how` brought up, and everything THAT brings up: More,
         * then what is in it, then the sheet one of those opens. Two deep
         * stopped at the names inside More and never pressed what they open.
         */
        const follow = async (how: readonly Control[], found: readonly Control[]) => {
          for (const control of found) {
            if (control.chosen || done.has(control.key)) continue
            done.add(control.key)
            const page = await open(path)
            for (const step of how) {
              await press(page, step)
              await settle(page)
            }
            const why = await press(page, control)
            pressed += 1
            if (why !== null) {
              dead.push({ screen: path, press: [...how, control].map((row) => row.key).join(' → '), why })
            }
            await settle(page)
            const further = why === null && how.length < DEEP - 1 && page.url() === start
            const raised = further ? await controlsOn(page) : []
            await page.context().close()
            await follow(
              [...how, control],
              raised.filter((row) => !onArrival.some((other) => other.key === row.key)),
            )
          }
        }
        await follow([], onArrival)
      }
    }

    await Promise.all(Array.from({ length: AT_ONCE }, walk))
    // A walk that found nothing to press has proved nothing.
    expect(pressed).toBeGreaterThan(250)
    expect(dead.map((row) => `${row.screen}  ${row.press}  ${row.why}`)).toEqual([])
  }, 900_000)
})
