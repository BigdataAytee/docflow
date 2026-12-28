/// <reference lib="dom" />
/**
 * THE LINE GOES WHILE SOMEBODY IS WORKING (owner, 28 Dec 2026). What they typed
 * is on the screen, is on the device, is sent when the line is back, once, and
 * by the next page when this one was closed. Nothing of it is there after sign-out.
 */
import type { BrowserContext, Page } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { COMPANY, type Tables, buildForAccount, signedIn, workerAnswers } from './account'
import { serveSite } from './site'
import { ENABLED, browserProfile } from './walk'

const until = async (what: string, is: () => boolean | Promise<boolean>): Promise<void> => {
  for (let tries = 0; tries < 150; tries += 1) {
    if (await is()) return
    await new Promise((done) => setTimeout(done, 100))
  }
  throw new Error(`never: ${what}`)
}

describe.skipIf(!ENABLED)('a line that comes and goes', () => {
  const profile = browserProfile()
  const tables: Tables = {
    companies: [{ id: COMPANY, name: 'Sola Ventures', locale_region: 'NG', locale_language: 'en', currency: 'NGN', phone: '0803 000 0000', version: 1 }],
    customers: [{ id: 'c0000000-0000-4000-8000-0000000000f1', company_id: COMPANY, kind: 'company', name: 'Ada Stores', labels: [], version: 1 }],
  }
  let context: BrowserContext
  let origin: string
  let stop: () => Promise<void>
  let page: Page
  /** Nothing gets to the records' server while it is cut, and what does get there may lose its answer. */
  let line: 'up' | 'cut' | 'no answer' = 'up'
  const names = (): unknown[] => (tables['customers'] ?? []).map(({ name }) => name)
  const waiting = (): Promise<number> => page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('docflow.waiting.')).length)

  beforeAll(async () => {
    ;({ origin, stop } = await serveSite({ site: buildForAccount() }))
    context = await profile.start()
    context.setDefaultTimeout(15_000)
    await signedIn(context, tables, {})
    await workerAnswers(context, '/api/assistant', () => ({ ok: true, on: true, owner: true, spent: 0, limit: 10_000 }))
    await context.route('https://records.example/**', async (route) => {
      if (line === 'cut') return route.abort('internetdisconnected')
      if (line === 'no answer' && route.request().method() === 'POST') {
        const asked = route.request().postDataJSON() as Record<string, unknown>
        if (tables['customers']?.some(({ id }) => id === asked['id']) !== true) tables['customers']?.push({ version: 1, ...asked })
        return route.abort('connectionreset')
      }
      return route.fallback()
    })
    page = await context.newPage()
  }, 90_000)
  afterAll(async () => {
    await context.close()
    await stop()
    profile.forget()
  })

  const add = async (name: string): Promise<void> => {
    await page.getByRole('button', { name: 'Add a customer' }).click()
    await page.getByLabel('Name', { exact: true }).fill(name)
    await page.getByRole('button', { name: 'Save' }).click()
    await page.waitForURL(/customers\/.+/)
    await page.getByText(name).first().waitFor()
  }

  it('keeps what is saved while it is gone, through a reload, and sends it once', async () => {
    await page.goto(`${origin}/customers`)
    await page.getByText('Ada Stores').first().waitFor()
    await until('the kept copy is whole', () => page.evaluate(async () => (await indexedDB.databases()).some(({ name }) => name === 'docflow-last')))
    await page.waitForTimeout(1_500)
    line = 'cut'
    await add('Bola Ventures')
    expect(names()).toEqual(['Ada Stores'])
    expect(await waiting()).toBe(1)

    // Closed, and opened again with still no line: the old records, and the new one with them.
    await page.goto(`${origin}/customers`)
    await page.getByText('Ada Stores').first().waitFor()
    await page.getByText('Bola Ventures').first().waitFor()
    line = 'up'
    await until('it is sent', () => names().length === 2)
    await until('nothing is waiting', async () => (await waiting()) === 0)
    expect(names()).toEqual(['Ada Stores', 'Bola Ventures'])
  }, 60_000)

  it('is not there twice when the answer was lost and not the question', async () => {
    await page.goto(`${origin}/customers`)
    await page.getByText('Bola Ventures').first().waitFor()
    line = 'no answer'
    await add('Chidi Supplies')
    await until('it got there', () => names().length === 3)
    await page.waitForTimeout(1_500)
    line = 'up'
    await until('nothing is waiting', async () => (await waiting()) === 0)
    expect(names()).toEqual(['Ada Stores', 'Bola Ventures', 'Chidi Supplies'])
  }, 60_000)
})
