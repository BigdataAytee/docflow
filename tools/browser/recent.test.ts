// @vitest-environment node
/** A buyer's spreadsheet as a table, the latest one asked for, and the chats gone back to (owner, 30 Dec 2026). */
import { readFileSync } from 'node:fs'

import type { BrowserContext, Page } from 'playwright'
import { afterAll, beforeAll, describe, expect, it, onTestFailed } from 'vitest'

import { COMPANY, buildForAccount, signedIn, workerAnswers } from './account'
import { serveSite } from './site'
import { ENABLED, browserProfile, openPage } from './walk'

const SHOTS = process.env['KEEP_SHOTS']
const HEADS = ['Line', 'Item number', 'Item description', 'Quantity', 'Unit']

describe.skipIf(!ENABLED)('a spreadsheet, the latest, and the chats before', () => {
  const profile = browserProfile()
  let context: BrowserContext
  let page: Page
  let complaints: string[]
  let stop: () => Promise<void>
  let origin: string
  let questions = 0
  beforeAll(async () => {
    const site = await serveSite({ site: buildForAccount() })
    ;({ origin, stop } = site)
    context = await profile.start()
    context.setDefaultTimeout(15_000)
    await signedIn(context, { companies: [{ id: COMPANY, name: 'Sola Ventures', locale_region: 'NG', locale_language: 'en', currency: 'NGN', address: '12 Creek Road', phone: '0803 000 0000' }] }, {})
    await workerAnswers(context, '/api/assistant', (_body, method) => {
      if (method === 'GET') return { ok: true, on: true, owner: true, spent: 0, limit: 10_000, told: '' }
      questions += 1
      return { ok: true, content: [{ type: 'text', text: 'Nobody owes you anything.' }], more: false, spent: 0, limit: 10_000 }
    })
    ;({ page, complaints } = await openPage(context, origin))
    page.setViewportSize({ width: 393, height: 851 })
  }, 60_000)
  afterAll(async () => {
    await context.close()
    await stop()
    profile.forget()
  })
  const button = (name: string | RegExp) => page.getByRole('button', { name })
  const shot = async (name: string): Promise<void> => void (SHOTS === undefined || (await page.screenshot({ path: `${SHOTS}/${name}.png` })))
  const heads = (of = page.locator('table').last()) => of.locator('th').allInnerTexts()
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
  const say = async (text: string): Promise<void> => {
    await page.getByRole('textbox', { name: 'Ask anything' }).fill(text)
    await button('Send').click()
  }
  const add = async (name: string, bytes: Buffer): Promise<void> => {
    await page.goto(`${origin}/requests`)
    await button(/New request/).first().click()
    await page.getByLabel('Add a PDF or file').setInputFiles({ name, mimeType: 'application/octet-stream', buffer: bytes })
    await page.waitForURL(/requests\/./)
  }

  /** How many chats this device has. */
  const kept = () => page.evaluate(() => new Promise<number>((done) => {
    const open = indexedDB.open('docflow-chats')
    open.onsuccess = () => {
      const count = open.result.transaction('whole').objectStore('whole').count()
      count.onsuccess = () => done(count.result)
    }
  }))

  it('is a table on the request, with every row and what matters across a phone', async () => {
    await add('PR-000771.xlsx', readFileSync('tools/browser/fixtures/buyer.xlsx'))
    const table = page.locator('main table')
    await table.waitFor()
    expect(await heads(table)).toEqual(HEADS)
    expect(await table.locator('tbody tr').count()).toBe(3)
    expect(await table.locator('tbody tr').first().innerText()).toMatch(/A100210[\s\S]*FILTER, OIL[\s\S]*20[\s\S]*Each/)
    // All of it across the phone, with nothing to push sideways.
    expect(await table.evaluate((all) => (all.parentElement?.scrollWidth ?? 0) - (all.parentElement?.clientWidth ?? 0))).toBeLessThanOrEqual(1)
    expect(await fits()).toBe(true)
    expect(await page.locator('main').innerText()).not.toContain('│')
    await table.scrollIntoViewIfNeeded()
    await shot('sheet')
    await button('Show all 17 columns').click()
    expect(await heads(table)).toHaveLength(17)
    expect(await fits()).toBe(true)
    await shot('sheet-all')
    await page.goto(`${origin}/requests`)
    // Its small picture is the table too: headings, lines and columns, all inside the frame.
    const small = page.locator('[data-sheet]').first()
    const drawn = () => small.evaluate((all) => {
      const rows = [...(all.firstElementChild?.children ?? [])].map((row) => [...row.children])
      const lefts = rows.map((row) => row.map((cell) => Math.round(cell.getBoundingClientRect().left)).join())
      return { rows: rows.map((row) => row.map((cell) => cell.textContent)), lined: new Set(lefts).size, over: all.scrollWidth - all.clientWidth }
    })
    await small.waitFor()
    for (const [name, look] of [['list', 'Gallery'], ['tiles', 'Tiles']] as const) {
      await page.getByLabel(look, { exact: true }).first().click()
      const { rows, lined, over } = await drawn()
      expect(rows).toHaveLength(4)
      expect(rows[0]).toEqual(HEADS.slice(1))
      expect(rows[1]).toEqual(['A100210', expect.stringMatching(/^FILTER, OIL/), '20', 'Each'])
      expect(lined).toBe(1)
      expect(over).toBeLessThanOrEqual(1)
      await shot(name)
    }
  }, 40_000)

  it('is a table in the chat, whether it is shown or asked for as one', async () => {
    await page.goto(`${origin}/assistant`)
    await say('show me the latest request')
    await page.locator('[data-card] table').waitFor()
    expect(await heads()).toEqual(HEADS)
    await shot('chat-sheet')
    await say('Display it for me in tabe')
    await expect.poll(() => page.locator('[data-card] table').count()).toBe(2)
    expect(await fits()).toBe(true)
    await shot('chat-table')
    expect(questions).toBe(0)
  }, 30_000)

  it('gives the one put in since, when the latest is asked for', async () => {
    onTestFailed(() => shot('failed'))
    await expect.poll(kept).toBe(1)
    await add('second.txt', Buffer.from('RFQ No: 0007123\nFROM: KANO FEEDS LTD\n1  HEX BOLT M12  2 PCS\n2  FAN BELT A42  5 PCS'))
    await page.getByText('HEX BOLT').first().waitFor()
    await page.goto(`${origin}/assistant`)
    await button('Recent chats').click()
    const panel = page.getByRole('dialog', { name: 'Recent chats' })
    await panel.getByRole('button', { name: /latest request/ }).waitFor()
    await shot('recent')
    await panel.getByRole('button', { name: /latest request/ }).click()
    await expect.poll(() => page.locator('[data-card] table').count()).toBe(2)
    await say('give me the latest one')
    await page.locator('[data-card]').last().getByText('HEX BOLT').waitFor()
    await say('put it in a table')
    await expect.poll(() => page.locator('table').count()).toBe(3)
    expect(await heads()).toEqual(['No.', 'Description', 'Qty', 'Unit'])
    await shot('latest')
    expect(questions).toBe(0)
  }, 40_000)

  it('stands beside the chat on a wide screen, and is gone when they sign out', async () => {
    await button('New chat').click()
    await say('who owes me money?')
    await page.getByText('Nobody owes you anything.').waitFor()
    await page.setViewportSize({ width: 1366, height: 768 })
    const beside = page.getByRole('complementary', { name: 'Recent chats' })
    await expect.poll(() => beside.getByRole('button').count()).toBe(2)
    await shot('wide')
    await expect.poll(kept).toBe(2)
    await page.goto(`${origin}/settings/account`)
    await button('Sign out').first().click()
    await page.getByRole('dialog').getByRole('button', { name: 'Sign out' }).click()
    await page.getByRole('heading', { name: 'Sign in to DocFlow' }).waitFor()
    await expect.poll(kept).toBe(0)
    expect(complaints).toEqual([])
  }, 40_000)
})
