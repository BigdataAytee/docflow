// @vitest-environment node
/**
 * A SIMPLE QUESTION, ALL THE WAY THROUGH: the finished site asks the Worker's
 * own code, and is answered. Every other suite pretended to be the Worker, so
 * one that crashed on every question passed them all (28 Dec 2026).
 */
import { join } from 'node:path'

import type { BrowserContext, Page } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import door from '../../worker/index'
import { pretendCloudflare } from '../../worker/pretend'
import { COMPANY, buildForAccount, signedIn } from './account'
import { serveSite } from './site'
import { ENABLED, browserProfile, openPage } from './walk'

const row = (at: number, reference: string, received: string, page: object) => ({
  id: `c0000000-0000-4000-8000-00000000e00${at}`, company_id: COMPANY, number: `REQ-000${at}`, buyer_name: 'Golden Sugar', buyer_reference: reference, received_at: received,
  changed_at: `${received}T00:00:00Z`, line_items: [{ description: `Hydraulic hose ${at}`, quantityMilli: 12_000 }], pages: [{ id: `p${at}`, text: '', addedAt: `${received}T00:00:00Z`, ...page }], version: 1,
})
const TABLES = {
  companies: [{ id: COMPANY, name: 'Sikky Ventures', locale_region: 'NG', locale_language: 'en', currency: 'NGN' }],
  requests: [row(1, 'RFQ 1', '2026-02-05', {}), row(2, 'PO 77', '2026-02-01', { order: {} }), row(3, 'PO 12', '2026-02-03', { order: {} })],
}
type Asked = { readonly messages: readonly { readonly role: string; readonly content?: string }[] }
const calling = (name: string, input: object) => ({ tool_calls: [{ index: 0, id: name, function: { name, arguments: JSON.stringify(input) } }] })

describe.skipIf(!ENABLED)('a simple question', () => {
  const profile = browserProfile()
  let context: BrowserContext
  let page: Page
  let stop: () => Promise<void>
  /** What the Worker does with each question, in turn, before it is itself again. */
  let broken: ('crash' | 'cut' | 'none')[] = []
  let questions = 0

  // What was found is the first line; under it, what the app has put on the screen.
  const model = ({ messages }: Asked): object => {
    const results = messages.filter(({ role }) => role === 'tool').map(({ content }) => JSON.parse((content ?? '{}').split('\n')[0] ?? '') as { rows?: { request_id: string }[]; number?: string; lines?: { description: string }[] })
    const opened = results.at(-1)
    if (opened === undefined) return calling('search_records', { kinds: ['purchase_order'] })
    if (opened.rows !== undefined) return calling('read_request', { request_id: opened.rows[0]?.request_id })
    return { content: `The latest is ${opened.number}, for ${opened.lines?.[0]?.description}.` }
  }

  beforeAll(async () => {
    const site = await serveSite({ site: buildForAccount() })
    stop = site.stop
    context = await profile.start()
    await signedIn(context, TABLES, {})
    const cloudflare = pretendCloudflare(model as never)
    await context.route('**/api/**', async (route) => {
      const request = route.request()
      const isQuestion = request.method() === 'POST'
      const wrong = isQuestion ? broken.shift() : undefined
      if (isQuestion) questions += 1
      if (wrong === 'none') return route.abort('connectionreset')
      if (wrong === 'crash') return route.fulfill({ status: 500, contentType: 'text/html', body: '<!DOCTYPE html>error code: 1101' })
      const how = { method: request.method(), headers: await request.allHeaders(), ...(isQuestion ? { body: request.postData() ?? '' } : {}) }
      delete how.headers['content-length']
      for (const name of Object.keys(how.headers)) if (name.startsWith(':')) delete how.headers[name]
      const answer = await door.fetch(new Request(request.url(), how), cloudflare.env as never, cloudflare.context)
      const body = await answer.text()
      return route.fulfill({ status: answer.status, contentType: answer.headers.get('content-type') ?? '', body: wrong === 'cut' ? body.slice(0, body.length / 2) : body })
    })
    ;({ page } = await openPage(context, site.origin))
    await page.setViewportSize({ width: 390, height: 844 })
    await page.getByRole('button', { name: 'Assistant' }).click()
    await page.getByText('Tell me what you need').waitFor()
  }, 120_000)
  afterAll(async () => {
    await context.close()
    await stop()
    profile.forget()
  })

  const box = () => page.getByRole('textbox', { name: 'Ask anything' })
  const ask = async (): Promise<void> => {
    await box().fill('the latest PO which is in order, tell me what is it about')
    await page.getByRole('button', { name: 'Send' }).click()
  }
  const answers = () => page.getByText('The latest is PO 12, for Hydraulic hose 3.')
  const shot = async (name: string): Promise<void> => void (process.env['KEEP_SHOTS'] === undefined || (await page.screenshot({ path: join(process.env['KEEP_SHOTS'], `${name}.png`) })))

  it('has no scroll bar in the box, until there is more than it holds', async () => {
    const bar = () => box().evaluate((field: HTMLTextAreaElement) => ({ over: field.scrollHeight - field.clientHeight, how: getComputedStyle(field).overflowY }))
    expect(await bar()).toEqual({ over: 0, how: 'hidden' })
    await box().fill('one line\nand two')
    expect(await bar()).toEqual({ over: 0, how: 'hidden' })
    await box().fill('a line\n'.repeat(30))
    expect((await bar()).how).toBe('auto')
    await box().fill('')
    expect(await bar()).toEqual({ over: 0, how: 'hidden' })
    await shot('box')
  })

  it('starts a new line with Enter, and sends nothing until the button is pressed', async () => {
    await box().click()
    await page.keyboard.type('the first line')
    await page.keyboard.press('Enter')
    await page.keyboard.type('and the second')
    expect(await box().inputValue()).toBe('the first line\nand the second')
    await page.keyboard.press('Control+Enter')
    expect(questions).toBe(0)
    await box().fill('')
  })

  it('is answered, by the Worker’s own code', async () => {
    await ask()
    await answers().waitFor()
    expect(questions).toBe(3)
    // The order itself, and not only words about it.
    await page.getByText('Purchase order PO 12').waitFor()
    await shot('answered')
  })

  it('is answered all the same after a crash, an answer cut in half and a dropped line', async () => {
    broken = ['crash', 'cut', undefined as never, 'none']
    await ask()
    await expect.poll(() => answers().count(), { timeout: 20_000 }).toBe(2)
    expect(await page.getByRole('button', { name: 'Try again' }).count()).toBe(0)
  }, 40_000)

  it('says it is not the connection when it is not, and one tap asks again', async () => {
    broken = ['crash', 'crash', 'crash']
    await ask()
    await page.getByText('It is not your connection').waitFor({ timeout: 15_000 })
    expect(await page.getByText('cannot be reached').count()).toBe(0)
    await shot('not-answered')
    await page.getByRole('button', { name: 'Try again' }).click()
    await expect.poll(() => answers().count(), { timeout: 20_000 }).toBe(3)
  }, 40_000)
})
