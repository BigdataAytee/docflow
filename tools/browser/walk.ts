/** Starting the real app in a real browser, for the suites in this folder. */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { type BrowserContext, type Page, chromium } from 'playwright'

import { launchOptions } from '../sweeps/serve'

/** `npm run test:browser` sets it: these need a build and a browser. */
export const ENABLED = process.env.BROWSER === '1'

/** One person's browser: what it keeps outlives `start` and `stop`. */
export function browserProfile() {
  const dir = mkdtempSync(join(tmpdir(), 'docflow-'))
  return {
    start: async (extra: string[] = []): Promise<BrowserContext> => {
      const { executablePath, args = [] } = launchOptions()
      const context = await chromium.launchPersistentContext(dir, {
        ...(executablePath === undefined ? {} : { executablePath }),
        args: [...args, ...extra],
        viewport: { width: 390, height: 844 },
      })
      context.setDefaultTimeout(10_000)
      return context
    },
    /** Not closed: gone, as when the battery dies or the phone wants the memory. */
    kill: () => execFileSync('pkill', ['-9', '-f', dir]),
    forget: () => rmSync(dir, { recursive: true, force: true }),
  }
}

/** A page, and everything it complained about. */
export async function openPage(context: BrowserContext, url: string) {
  const page = await context.newPage()
  const complaints: string[] = []
  page.on('pageerror', (error) => complaints.push(error.message))
  page.on('console', (message) => {
    // A meta policy cannot carry this one; `_headers` does (`src/web/csp.ts`).
    if (message.type() === 'error' && !message.text().includes("'frame-ancestors' is ignored")) {
      complaints.push(message.text())
    }
  })
  await page.goto(url)
  return { page, complaints }
}

/** Through the first-run screens to Home, as somebody new would go. */
export async function setUp(page: Page, business = 'Sola Ventures'): Promise<void> {
  await page.getByRole('button', { name: 'Get started' }).click()
  await page.getByLabel('Business name').fill(business)
  await page.getByRole('button', { name: 'Save and continue' }).click()
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Go to Home first' }).click()
  await page.getByRole('searchbox').waitFor()
}

/** The words in it, as a reader copies them: each run's ActualText. */
export function pdfText(path: string): string {
  return [...readFileSync(path, 'latin1').matchAll(/ActualText <FEFF([0-9A-F]+)>/g)]
    .map((run) => Buffer.from(run[1] ?? '', 'hex').swap16().toString('utf16le'))
    .join('\n')
}
