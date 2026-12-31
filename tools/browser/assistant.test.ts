/**
 * THE OWNER'S OWN FLOW, in a real browser: an enquiry as a PDF, "use the Sikky
 * template, add 50%, quote this", and out comes a draft and its PDF.
 *
 * The model is scripted; the PDF is really read, the page really drawn, the
 * account's rows really written, and the policy the host sends really in force.
 */
import { readFileSync } from 'node:fs'

import type { BrowserContext, Page } from 'playwright'
import { afterAll, beforeAll, beforeEach, describe, expect, it, onTestFailed } from 'vitest'

import { COMPANY, type Tables, buildForAccount, dropFile, signedIn, workerAnswers } from './account'
import { serveSite } from './site'
import { ENABLED, browserProfile, openPage } from './walk'

const SHOTS = process.env['KEEP_SHOTS']
const LINES = [
  ['32A66-10101', 'STARTER ASSY 24V', 2],
  ['32A68-00401', 'ALTERNATOR 24V;TYPE MARINE,CURRENT 50A,PHASE QUANTITY SINGLE,ENCLOSURE RATING IP68', 1],
  ['MD-332-1', 'FUEL PIPE NO 1', 6],
] as const
const RFQ = `<body style="font:14px sans-serif"><h2>FLOUR MILLS PLC</h2><p>REQUEST FOR QUOTATION</p><p>REF: PR 0099231</p><p>Delivery location: Apapa, Lagos</p>
<table cellpadding="6">${LINES.map(([number, name, many], at) => `<tr><td>${at + 1}</td><td>${number}</td><td style="white-space:nowrap;font-size:9px">${name}</td><td>${many} PCS</td></tr>`).join('')}</table>
<p>Kindly quote your best price.</p></body>`

const document = (id: string, over: object) => ({
  id, company_id: COMPANY, type: 'quotation', status: 'issued', currency: 'NGN', total_minor: 0, version: 1, created_at: '2026-02-01T00:00:00Z', issue_date: '2026-02-01', ...over,
})
const item = (id: string, description: string, unitPriceMinor: number) => ({ id, description, quantityMilli: 1000, unitPriceMinor, taxable: true })

describe.skipIf(!ENABLED)('the assistant', () => {
  const profile = browserProfile()
  let context: BrowserContext
  let page: Page
  let stop: () => Promise<void>
  let complaints: string[]
  let origin: string
  const asked: { messages: { role: string; content: { type: string; text?: string; content?: string }[] }[] }[] = []
  const tables: Tables = {
    companies: [{ id: COMPANY, name: 'Sikky Ventures', letterhead: 'sikky', locale_region: 'NG', locale_language: 'en', currency: 'NGN', address: '12 Creek Road, Apapa', phone: '0803 000 0000' }],
    customers: [{ id: 'c0000000-0000-4000-8000-00000000f001', company_id: COMPANY, kind: 'company', name: 'Flour Mills Plc', labels: [] }],
    documents: [
      document('c0000000-0000-4000-8000-00000000d001', { issued_reference: 'QUO-0001', customer_id: 'c0000000-0000-4000-8000-00000000f001', line_items: [item('a', '32A66-10101 – STARTER ASSY 24V', 4_000_000), item('b', 'MD-332-1 – FUEL PIPE NO 1', 700_000)] }),
      document('c0000000-0000-4000-8000-00000000d003', { type: 'invoice', issued_reference: 'INV-0003', customer_id: 'c0000000-0000-4000-8000-00000000f001', total_minor: 5_700_000, terms: 'Cash only', line_items: [item('p', 'Pump', 5_000_000), item('q', 'Belt', 700_000)] }),
      document('c0000000-0000-4000-8000-00000000d004', { type: 'waybill', status: 'draft', issued_reference: null, customer_id: 'c0000000-0000-4000-8000-00000000f001', driver_name: 'Ali', dispatch_date: '2026-02-02', delivery_address: 'Old Wharf', line_items: [{ id: 'w', description: 'Pump', quantityMilli: 1000, taxable: true }] }),
    ],
  }
  const tool = (name: string, input: object) => ({ type: 'tool_use', id: `t${asked.length}${name}`, name, input })
  const script = [
    () => [tool('search_records', { query: 'Flour Mills', kinds: ['customer'] }), tool('find_past_prices', { parts: LINES.map(([part_number]) => ({ part_number })) })],
    () => [
      tool('create_document', {
        type: 'quotation', customer_id: 'c0000000-0000-4000-8000-00000000f001', template: 'sikky', markup_percent: 50, file_ids: ['f1'],
        buyer_reference: 'PR 0099231', delivery_place: 'Apapa, Lagos', delivery_time: '3 weeks', vat_note: 'Not included', valid_days: 30,
        lines: LINES.map(([part_number, description, quantity]) => ({
          part_number, description, quantity, unit: 'PCS',
          ...(part_number === '32A66-10101' ? { price_from_document: 'c0000000-0000-4000-8000-00000000d001', price_from_line: 'a' } : {}),
        })),
      }),
    ],
    () => [{ type: 'text', text: 'Two of these you have quoted before. The alternator you have never priced, so it is blank.' }],
    () => [
      tool('change_document', {
        document_id: 'inv 3', customer_address: '9 Creek Road, Apapa', due_date: '2027-01-31', take_off_terms: ['cash'],
        change_lines: [{ line: 1, description: 'Water pump', quantity: 4, unit_price: '52000' }], remove_lines: [2],
      }),
    ],
    () => [{ type: 'text', text: 'The pump is right on a corrected copy.' }],
    () => [tool('change_document', { document_id: 'c0000000-0000-4000-8000-00000000d004', driver: 'Musa Bello', vehicle: 'LSR 482 XB', take_off: ['dispatch_date', 'delivery_place'] })],
    () => [{ type: 'text', text: 'Musa is on it.' }],
  ]
  let told = ''
  let learned: readonly string[] = []
  const button = (name: string | RegExp) => page.getByRole('button', { name })
  const shot = async (name: string): Promise<void> => void (SHOTS === undefined || (await page.screenshot({ path: `${SHOTS}/${name}.png` })))

  beforeAll(async () => {
    const site = await serveSite({ site: buildForAccount() })
    origin = site.origin
    stop = site.stop
    context = await profile.start()
    await signedIn(context, tables, {
    })
    await workerAnswers(context, '/api/assistant', (body, method) => {
      const standing = () => ({ ok: true, on: true, owner: true, spent: 1_200, limit: 10_000, told, learned })
      if (method === 'GET') return standing()
      const kept = (body as { learned?: readonly string[] }).learned
      if (kept !== undefined) {
        learned = kept
        return standing()
      }
      const words = (body as { told?: string }).told
      if (words !== undefined) {
        told = words
        return standing()
      }
      asked.push(body as (typeof asked)[number])
      const content = (script[asked.length - 1] ?? (() => [{ type: 'text', text: 'Done.' }]))()
      return { ok: true, content, more: content.some((block) => block.type === 'tool_use'), spent: 1_200 + asked.length * 80, limit: 10_000 }
    })
    ;({ page, complaints } = await openPage(context, origin))
  }, 120_000)
  // Once one step is lost the rest only wait: the first failure is the one to read.
  let lost = false
  beforeEach((test) => {
    if (lost) test.skip()
    onTestFailed(async () => {
      lost = true
      await shot('failed')
      console.log(page.url(), complaints, (await page.locator('body').innerText()).slice(0, 1500))
    })
  })
  afterAll(async () => {
    await context.close()
    await stop()
    profile.forget()
  })

  it('quotes an enquiry from its PDF, and saves only when told to', async () => {
    const paper = await context.newPage()
    await paper.setContent(RFQ)
    const rfq = await paper.pdf({ format: 'A4' })
    await paper.close()

    await button('Assistant').waitFor()
    await shot('home')
    await button('Assistant').click()
    await page.getByText('Tell me what you need').waitFor()
    await shot('empty')
    await button('My settings').click()
    await page.getByRole('textbox', { name: 'My settings' }).fill('Prices are valid for 14 days.')
    await shot('mine')
    await button('Save my settings').click()
    await page.getByRole('dialog').waitFor({ state: 'detached' })
    expect(told).toBe('Prices are valid for 14 days.')
    await dropFile(page, 'RFQ PR 0099231.pdf', 'application/pdf', rfq)
    await page.getByText('This looks like a request. Add it to your Requests?').waitFor()
    await shot('dropped')
    await button('No, thanks').click()
    await page.getByRole('dialog').waitFor({ state: 'detached' })
    await page.getByRole('textbox', { name: 'Ask anything' }).fill('use the Sikky template, add 50% to the prices, delivery 3 weeks, VAT not included, valid 30 days, quote this')
    await button('Send').click()
    await button('Create it').waitFor()
    await page.getByText('so it is blank').waitFor()
    await shot('card')
    // The document is what they see: its top clear of the header, and most of the page above the box.
    const [top, bar, box] = [await page.locator('[data-card] article').first().boundingBox(), await page.locator('header').first().boundingBox(), await page.locator('form').boundingBox()]
    expect(top?.y ?? 0).toBeGreaterThan(0)
    expect(top?.y ?? 999, JSON.stringify([top, bar, box])).toBeLessThan((box?.y ?? 0) / 2)

    // The PDF's own words went, with every part number whole.
    const [first] = asked
    for (const [number, name] of LINES) expect(first?.messages[0]?.content.map((block) => block.text).join('\n')).toMatch(new RegExp(`${number}[\\s\\S]*${name}`))
    // What it was told: the past prices, off the account's own rows.
    expect(asked[1]?.messages.at(-1)?.content.map((block) => block.content).join('\n')).toContain('₦40,000.00')
    expect(tables['documents']).toHaveLength(3)
    expect(tables['requests'] ?? []).toHaveLength(0)

    const card = page.locator('[data-card]')
    expect(await card.innerText()).toMatch(/₦120,000\.00[\s\S]*50% added to every price[\s\S]*2 with no price/)
    // On their own paper, each item numbered, and called by a short name though the model copied it all out.
    expect(await card.locator('article').first().innerText()).toMatch(/SADIKU STREET[\s\S]*S\/N[\s\S]*1\.[\s\S]*STARTER ASSY[\s\S]*2\.[\s\S]*Marine alternator 24V 50A, 32A68-00401/)
    expect(await card.innerText()).not.toContain('ENCLOSURE')
    await card.getByRole('textbox', { name: /What is the address of Flour Mills Plc/ }).fill('2 Wharf Road\nApapa, Lagos')
    await expect.poll(() => card.locator('article').first().innerText()).toContain('2 Wharf Road')
    await shot('address')
    await button('Use ₦10,500.00').click()
    await card.getByText('1 with no price').waitFor()
    expect(await card.innerText()).toContain('₦183,000.00')
    expect(await card.innerText(), 'no price is blank, not nothing').not.toContain('₦0.00')
    await button('Create it').click()
    await page.getByText(/is saved as a draft/).waitFor()
    await shot('saved')

    const made = tables['documents']?.[3]
    expect(made).toMatchObject({ status: 'draft', type: 'quotation', customer_id: 'c0000000-0000-4000-8000-00000000f001' })
    expect(made?.['terms']).toBe('Availability: in stock\nDelivery timeline: 3 weeks\nValidity of quote: 30 days\nVAT: Not included\nYour reference: PR 0099231\nDelivery to: Apapa, Lagos')
    expect(tables['customers']?.[0]).toMatchObject({ address: '2 Wharf Road\nApapa, Lagos' })
    expect(tables['requests']?.[0]).toMatchObject({ quotation_id: made?.['id'] })
  }, 60_000)

  it('hands over the PDF, and has it all written down', async () => {
    await button('Share PDF').click()
    const coming = page.waitForEvent('download')
    await button('Save the PDF').click()
    const bytes = readFileSync((await (await coming).path()) as string)
    expect(bytes.subarray(0, 5).toString()).toBe('%PDF-')
    expect(bytes.length).toBeGreaterThan(10_000)
    if (SHOTS !== undefined) await (await coming).saveAs(`${SHOTS}/made.pdf`)
    await page.keyboard.press('Escape')
    const again = page.waitForEvent('download')
    await button('Download PDF').click()
    expect(readFileSync((await (await again).path()) as string).equals(bytes)).toBe(true)
    await expect.poll(() => (tables['assistant_log'] ?? []).map((row) => row['did'])).toEqual(['request_created', 'draft_created', 'linked', 'pdf_made'])
  })

  it('is still there after looking at something else, and shows what it did', async () => {
    await page.keyboard.press('Escape')
    await button('Open it').last().click()
    await page.waitForURL(/edit/)
    await page.goBack()
    await page.getByText(/is saved as a draft/).waitFor()
    await page.goto(`${origin}/settings/data`)
    await button('My settings').waitFor()
    expect(await page.locator('body').innerText()).not.toContain('Free today')
    await page.getByText(/^Saved .* as a draft/).waitFor()
    await page.getByRole('switch', { name: 'Assistant' }).scrollIntoViewIfNeeded()
    await shot('settings')
    expect(complaints).toEqual([])
  })

  it('changes a document already issued on a corrected copy, and a draft where it stands', async () => {
    await page.goto(`${origin}/assistant`)
    const issued = JSON.stringify(tables['documents']?.[1])
    const ask = async (words: string): Promise<void> => {
      await page.getByRole('textbox', { name: /Ask anything|Say what to change/ }).fill(words)
      await button('Send').click()
    }
    await ask('on invoice 3 the pump is a water pump, 4 of them at 52,000, take off the belt and the cash line, address 9 Creek Road, Apapa, due end of January')
    await page.getByText('on a corrected copy.').waitFor()
    const card = page.locator('[data-card]').last()
    await card.getByText('A corrected copy of INV-0003').waitFor()
    await card.getByText('Cancel INV-0003 before you issue this one').waitFor()
    expect(await card.locator('article').first().innerText()).toMatch(/9 Creek Road[\s\S]*Water pump[\s\S]*52,000[\s\S]*208,000/)
    await shot('corrected')
    await card.getByRole('button', { name: 'Create it' }).click()
    await expect.poll(() => tables['documents']?.length).toBe(5)
    const copy = tables['documents']?.[4]
    expect(copy).toMatchObject({ status: 'draft', type: 'invoice', supersedes_id: 'c0000000-0000-4000-8000-00000000d003', due_date: '2027-01-31', line_items: [{ id: 'p', description: 'Water pump', quantityMilli: 4000, unitPriceMinor: 5_200_000 }] })
    expect(copy?.['terms'] ?? null).toBeNull()
    expect(JSON.stringify(tables['documents']?.[1])).toBe(issued)

    await ask('on the waybill the driver is Musa Bello, vehicle LSR 482 XB, no dispatch date and no address')
    await page.getByText('Musa is on it.').waitFor()
    await shot('waybill')
    await button('Save the change').click()
    await expect.poll(() => tables['documents']?.[2]).toMatchObject({ status: 'draft', driver_name: 'Musa Bello', vehicle_number: 'LSR 482 XB', dispatch_date: null, delivery_address: null })

    // Put right once, and kept for next time (owner, 31 Dec 2026).
    await ask('No. Don’t put the colour in the description')
    await page.getByText('Noted for next time').waitFor()
    await expect.poll(() => learned).toEqual(['Don’t put the colour in the description'])
    await shot('noted')

    // What a customer wrote, copied into the box: asked about at once, and kept on a tap.
    const wanted = 'RFQ No: 0007123\nGood afternoon, how much are these?\n2 pcs hex bolt M12\n5 pcs fan belt A42'
    const turns = asked.length
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin })
    await page.evaluate((words) => navigator.clipboard.writeText(words), wanted)
    await page.getByRole('textbox', { name: 'Ask anything' }).focus()
    await page.keyboard.press('ControlOrMeta+V')
    await page.getByText('Add it to your Requests?').waitFor()
    await expect.poll(() => page.getByRole('textbox', { name: 'Is this its number?' }).inputValue()).toBe('RFQ 0007123')
    await shot('asks')
    const before = tables['requests']?.length ?? 0
    expect(await page.getByRole('textbox', { name: 'Ask anything' }).inputValue(), 'the words are in the box behind it').toBe(wanted)
    await button('Yes, add it').click()
    await page.getByText('In Requests, as RFQ 0007123').last().waitFor()
    await shot('in-requests')
    await expect.poll(() => tables['requests']?.length).toBe(before + 1)
    expect(JSON.stringify(tables['requests']?.at(-1))).toContain('fan belt A42')
    await expect.poll(() => tables['requests']?.at(-1)).toMatchObject({ buyer_reference: 'RFQ 0007123', pages: [{ called: true }] })
    expect(asked, 'nothing asked of the model').toHaveLength(turns)

    // Asked to see one, the page itself comes up at once, and the model is not asked.
    await ask('Display quotation 1')
    await page.getByText(/^QUO-0001, Flour Mills/).waitFor()
    expect(asked).toHaveLength(turns)
    expect(await page.locator('[data-card]').last().locator('article').innerText()).toContain('STARTER ASSY')
    await shot('displayed')

    // The draft says so too, with the way to the one that has to go first.
    await page.goto(`${origin}/edit/${String(copy?.['id'])}`)
    await page.getByText('This is to replace INV-0003, which still stands.', { exact: false }).waitFor()
    await shot('standing')
    await page.getByText('This is to replace INV-0003').click()
    await page.waitForURL(/d003/)
    expect(complaints).toEqual([])
  }, 60_000)

  it('asks before anybody leaves a document unsaved, and again if the phone closed it', async () => {
    const make = () => {
      script[asked.length] = () => [tool('create_document', { type: 'invoice', new_customer: { name: 'Okoro and Sons' }, lines: [{ description: 'Cement', quantity: 5, unit_price: '9000' }] })]
      script[asked.length + 1] = () => [{ type: 'text', text: 'Five bags.' }]
      return page.getByRole('textbox', { name: 'Ask anything' }).fill('make an invoice for Okoro and Sons, 5 cement at 9,000').then(() => button('Send').click())
    }
    const before = tables['documents']?.length ?? 0
    await page.goto(origin)
    await button('Assistant').click()
    await make()
    await page.getByText('Five bags.').waitFor()
    // The phone's own Back.
    await page.goBack()
    const question = page.getByRole('dialog', { name: 'Save this draft before you go?' })
    await question.waitFor()
    await shot('leaving')
    await question.getByRole('button', { name: 'Back to the chat' }).click()
    await button('Create it').waitFor()

    // Closed under them, and opened again.
    await page.goto(origin)
    const later = page.getByRole('dialog', { name: /You left the chat without saving this/ })
    await later.getByText(/Okoro and Sons/).waitFor()
    await shot('left-before')
    await later.getByRole('button', { name: 'Save as a draft' }).click()
    await page.getByText('Saved with your drafts').waitFor()
    expect(tables['documents']).toHaveLength(before + 1)
    expect(tables['documents']?.at(-1)).toMatchObject({ status: 'draft', type: 'invoice', line_items: [{ description: 'Cement', quantityMilli: 5000, unitPriceMinor: 900_000 }] })
    await page.reload()
    await button('Assistant').waitFor()
    await page.waitForTimeout(500)
    expect(await page.getByRole('dialog').count()).toBe(0)
    expect(complaints).toEqual([])
  }, 60_000)
})
