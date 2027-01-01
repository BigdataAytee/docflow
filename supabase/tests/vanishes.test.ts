/**
 * NOTHING EVER VANISHES SILENTLY (owner, 1 Jan 2027), asked of the database
 * itself, with no app in front of it: signed in as the owner, as staff, as
 * another business, and with the server's own key.
 */
import { Client } from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { applyMigrations, connectionString, supabaseClaims } from './apply'

const ACME = '11111111-1111-1111-1111-111111111111'
const RIVAL = '22222222-2222-2222-2222-222222222222'
const OWNER = 'aaaa0000-0000-0000-0000-0000000000a1'
const STAFF = 'aaaa0000-0000-0000-0000-0000000000a2'
const RIVAL_OWNER = 'bbbb0000-0000-0000-0000-0000000000b1'
const NEW = 'cccc0000-0000-0000-0000-0000000000c1'
const id = (n: number) => `00000000-0000-0000-0000-0000000000${String(n).padStart(2, '0')}`
const [OKORO, LONELY, DRAFT, INVOICE, WAYBILL, QUOTE, REQUEST, ITEM, PAID, PICTURE, MINE, RECEIPT] = Array.from({ length: 12 }, (_, at) => id(at + 1)) as [string, string, string, string, string, string, string, string, string, string, string, string]

let db: Client
const run = async (sql: string, values: unknown[] = []) => (await db.query(sql, values)).rows as Record<string, unknown>[]
/** As somebody signed in. It stays done, as it would. */
async function as<T>(user: string, work: () => Promise<T>, company = ACME): Promise<T> {
  await db.query('begin')
  try {
    await db.query('set local role authenticated')
    await db.query(`select set_config('request.jwt.claims', $1, true)`, [supabaseClaims(company, user)])
    const done = await work()
    await db.query('commit')
    return done
  } catch (cause) {
    await db.query('rollback')
    throw cause
  }
}
const refused = (user: string, sql: string, values: unknown[] = [], company = ACME) => expect(as(user, () => run(sql, values), company))
const log = () => run(`select action, kind, sort, name, reason, who_name from public.activity order by at, id`)
const binned = () => run(`select record_id, kind, name, sort, deleted_by_name from public.bin order by kind, record_id`)
const one = async (table: string, which: string) => (await run(`select * from public.${table} where id = $1`, [which]))[0]

beforeAll(async () => {
  db = new Client({ connectionString: connectionString() })
  await db.connect()
  await applyMigrations(db)
}, 60_000)
afterAll(async () => void (await db?.end()))

beforeEach(async () => {
  await db.query('delete from public.companies')
  await db.query('delete from auth.users')
  await db.query(`insert into public.companies (id, name, currency, locale_region) values ($1, 'Sola Ventures', 'NGN', 'NG'), ($2, 'Rival', 'NGN', 'NG')`, [ACME, RIVAL])
  await db.query(`insert into public.users (id, company_id, role, display_name, email) values ($1, $4, 'owner', 'Ada', 'ada@example.com'), ($2, $4, 'staff', 'Bola', 'bola@example.com'), ($3, $5, 'owner', 'Chidi', 'chidi@example.com')`, [OWNER, STAFF, RIVAL_OWNER, ACME, RIVAL])
  await db.query(`insert into public.customers (id, company_id, kind, name) values ($1, $3, 'company', 'Okoro'), ($2, $3, 'company', 'Lonely')`, [OKORO, LONELY, ACME])
  const line = JSON.stringify([{ id: 'a', description: 'Hose', quantityMilli: 1000, unitPriceMinor: 100, taxable: false }])
  await db.query(
    `insert into public.documents (id, company_id, type, status, currency, customer_id, line_items, total_minor, issued_reference, reference_override, converted_from_id) values
      ($1, $7, 'quotation', 'draft', 'NGN', $8, $9, 100, null, 'QUO-77', null), ($2, $7, 'invoice', 'issued', 'NGN', $8, $9, 100, 'INV-0001', null, null),
      ($3, $7, 'waybill', 'issued', 'NGN', $8, $9, 0, 'WAY-0001', null, $2), ($4, $7, 'quotation', 'issued', 'NGN', $8, $9, 100, 'QUO-0001', null, null),
      ($5, $7, 'receipt', 'issued', 'NGN', $8, $9, 100, 'REC-0001', null, null), ($6, $7, 'invoice', 'draft', 'NGN', null, '[]', 0, null, null, null)`,
    [DRAFT, INVOICE, WAYBILL, QUOTE, RECEIPT, MINE, ACME, OKORO, line],
  )
  await db.query(`insert into public.assets (id, company_id, kind, data_url) values ($1, $2, 'request_page', 'data:image/png;base64,AA')`, [PICTURE, ACME]).catch(async () => db.query(`insert into public.assets (id, company_id, kind) values ($1, $2, 'request_page')`, [PICTURE, ACME]))
  await db.query(`insert into public.requests (id, company_id, number, received_at, changed_at, customer_id, quotation_id, pages) values ($1, $2, 'REQ-0007', now(), now(), $3, $4, $5)`, [REQUEST, ACME, LONELY, DRAFT, JSON.stringify([{ id: 'p', text: 'x', assetId: PICTURE, addedAt: '' }])])
  await db.query(`insert into public.items (id, company_id, name) values ($1, $2, 'Hose')`, [ITEM, ACME])
  await db.query(`insert into public.payments (id, company_id, customer_id, currency, amount_minor, paid_at, method, source, idempotency_key) values ($1, $2, $3, 'NGN', 60, now(), 'cash', 'manual', 'pay')`, [PAID, ACME, OKORO])
  await db.query(`insert into public.payment_allocations (company_id, payment_id, invoice_id, amount_minor) values ($1, $2, $3, 60)`, [ACME, PAID, INVOICE])
})

describe('what was issued is never deleted', () => {
  it.each([
    ['an invoice', 'documents', INVOICE], ['a waybill', 'documents', WAYBILL], ['a quotation', 'documents', QUOTE], ['a receipt', 'documents', RECEIPT],
    ['a payment', 'payments', PAID],
  ])('%s: by nobody, the server’s own key included', async (_, table, which) => {
    await refused(OWNER, `delete from public.${table} where id = $1`, [which]).rejects.toThrow(/never deleted/)
    await refused(STAFF, `delete from public.${table} where id = $1`, [which]).rejects.toThrow(/never deleted/)
    await db.query('set role service_role')
    await expect(db.query(`delete from public.${table} where id = $1`, [which])).rejects.toThrow(/never deleted/)
    await db.query('reset role')
    expect(await one(table, which)).toBeDefined()
  })
  it('nor by making it a draft first, nor by emptying the table or the business', async () => {
    await refused(OWNER, `update public.documents set status = 'draft' where id = $1`, [INVOICE]).rejects.toThrow(/stays issued/)
    await refused(OWNER, `truncate public.documents cascade`).rejects.toThrow(/permission denied/)
    for (const user of [OWNER, STAFF]) await refused(user, `delete from public.companies where id = $1`, [ACME]).rejects.toThrow(/not deleted this way/)
    await refused(OWNER, `delete from public.payment_allocations where payment_id = $1`, [PAID]).rejects.toThrow(/never deleted/)
  })
  it('its sums are not touched either, nor a payment’s', async () => {
    await refused(OWNER, `update public.documents set total_minor = 1 where id = $1`, [INVOICE]).rejects.toThrow(/never altered/)
    await refused(OWNER, `update public.payments set amount_minor = 1 where id = $1`, [PAID]).rejects.toThrow(/never altered/)
    await refused(OWNER, `update public.payment_allocations set amount_minor = 1 where payment_id = $1`, [PAID]).rejects.toThrow(/never altered/)
  })
  it('closing the business still takes everything with it (0017)', async () => {
    await db.query(`delete from public.companies where id = $1`, [ACME])
    expect(await run('select 1 from public.activity')).toHaveLength(0)
  })
})

describe('cancelling', () => {
  const cancel = `update public.documents set status = 'void', cancel_reason = $2 where id = $1`
  it('is the owner’s, with a reason, and is written down', async () => {
    await refused(STAFF, cancel, [WAYBILL, 'Wrong']).rejects.toThrow(/Only the owner/)
    await refused(OWNER, cancel, [WAYBILL, '  ']).rejects.toThrow(/needs a reason/)
    await as(OWNER, () => run(cancel, [WAYBILL, 'Never left']))
    expect(await one('documents', WAYBILL)).toMatchObject({ status: 'void', issued_reference: 'WAY-0001', cancel_reason: 'Never left', cancelled_at: expect.any(Date) })
    expect(await log()).toEqual([{ action: 'cancelled', kind: 'documents', sort: 'waybill', name: 'WAY-0001', reason: 'Never left', who_name: 'Ada' }])
    await refused(OWNER, `update public.documents set cancel_reason = 'Other' where id = $1`, [WAYBILL]).rejects.toThrow(/stays as it was given/)
    await refused(OWNER, `update public.documents set status = 'issued' where id = $1`, [WAYBILL]).rejects.toThrow(/stays issued/)
  })
  const back = (reason: string | null): [string, unknown[]] => [`insert into public.payments (company_id, customer_id, currency, amount_minor, paid_at, method, source, reversal_of_id, cancel_reason) values ($1, $2, 'NGN', 60, now(), 'cash', 'manual', $3, $4)`, [ACME, OKORO, PAID, reason]]
  it('a payment the same: another line, never a change', async () => {
    await refused(STAFF, ...back('Typed wrong')).rejects.toThrow(/Only the owner/)
    await refused(OWNER, ...back(null)).rejects.toThrow(/needs a reason/)
    await as(OWNER, () => run(...back('Typed wrong')))
    expect(await one('payments', PAID)).toMatchObject({ amount_minor: '60' })
    expect(await log()).toMatchObject([{ action: 'cancelled', kind: 'payments', name: 'INV-0001', reason: 'Typed wrong' }])
    await refused(STAFF, `select public.record_payment('k', $1)`, [JSON.stringify({ currency: 'NGN', amount_minor: 60, paid_at: new Date(), method: 'cash', reversal_of_id: PAID })]).rejects.toThrow()
  })
  it('staff still put money taken already on its bill, the same money, and only if it is on none', async () => {
    const move = `select public.move_payment($1, 'move', $2, 'Put on its bill')`
    await refused(STAFF, move, [PAID, JSON.stringify([{ invoice_id: INVOICE, amount_minor: 60 }])]).rejects.toThrow(/is on a bill/)
    await db.query(`insert into public.payments (id, company_id, customer_id, currency, amount_minor, paid_at, method, source) values ($1, $2, $3, 'NGN', 40, now(), 'cash', 'manual')`, [id(40), ACME, OKORO])
    await refused(STAFF, move, [id(40), JSON.stringify([{ invoice_id: INVOICE, amount_minor: 41 }])]).rejects.toThrow(/does not fit/)
    for (let twice = 0; twice < 2; twice += 1) await as(STAFF, () => run(move, [id(40), JSON.stringify([{ invoice_id: INVOICE, amount_minor: 40 }])]))
    expect(await run(`select amount_minor, reversal_of_id is not null as back from public.payments where id <> $1 order by back, amount_minor`, [PAID])).toEqual([{ amount_minor: '40', back: false }, { amount_minor: '40', back: false }, { amount_minor: '40', back: true }])
  })
})

describe('the Bin', () => {
  const remove = (table: string) => `delete from public.${table} where id = $1`
  it('takes a draft and gives it back exactly, number and all, to where it was', async () => {
    const before = await one('documents', DRAFT)
    await as(STAFF, () => run(remove('documents'), [DRAFT]))
    expect(await one('documents', DRAFT)).toBeUndefined()
    expect((await one('requests', REQUEST))?.['quotation_id']).toBeNull()
    expect(await binned()).toEqual([{ record_id: DRAFT, kind: 'documents', name: 'QUO-77', sort: 'quotation', deleted_by_name: 'Bola' }])
    await as(OWNER, () => run(`select public.restore_from_bin($1)`, [DRAFT]))
    expect(await one('documents', DRAFT)).toEqual(before)
    expect((await one('requests', REQUEST))?.['quotation_id']).toBe(DRAFT)
    expect(await binned()).toEqual([])
    expect((await log()).map(({ action, who_name }) => [action, who_name])).toEqual([['deleted', 'Bola'], ['restored', 'Ada']])
    // Asked twice, done once.
    await as(OWNER, () => run(`select public.restore_from_bin($1)`, [DRAFT]))
    expect(await log()).toHaveLength(2)
  })
  it('the same for a request, with its picture kept, an item and a customer', async () => {
    const before = await Promise.all([one('requests', REQUEST), one('items', ITEM), one('customers', LONELY)])
    await as(OWNER, async () => {
      await run(remove('requests'), [REQUEST])
      await run(remove('items'), [ITEM])
      await run(remove('customers'), [LONELY])
    })
    expect((await binned()).map(({ name }) => name)).toEqual(['Lonely', 'Hose', 'REQ-0007'])
    expect(await one('assets', PICTURE)).toBeDefined()
    // The customer comes back with the request that was theirs.
    await as(OWNER, () => run(`select public.restore_from_bin($1), public.restore_from_bin($2)`, [REQUEST, ITEM]))
    expect(await Promise.all([one('requests', REQUEST), one('items', ITEM), one('customers', LONELY)])).toEqual(before)
  })
  it('a payment link', async () => {
    const links = JSON.stringify([{ provider: 'paystack', value: 'https://paystack.com/pay/x' }, { provider: 'opay', value: '080' }])
    await db.query(`update public.companies set payment_links = $2 where id = $1`, [ACME, links])
    await as(OWNER, () => run(`update public.companies set payment_links = payment_links - 0 where id = $1`, [ACME]))
    expect(await binned()).toMatchObject([{ record_id: 'link:paystack', kind: 'payment_link', name: 'paystack' }])
    await as(OWNER, () => run(`select public.restore_from_bin('link:paystack')`))
    expect((await one('companies', ACME))?.['payment_links']).toHaveLength(2)
  })
  it('not a draft nobody put anything on', async () => {
    await as(STAFF, () => run(remove('documents'), [MINE]))
    expect(await binned()).toEqual([])
  })
  it('a customer with a document, or a payment, is not deleted by anybody', async () => {
    await refused(OWNER, remove('customers'), [OKORO]).rejects.toThrow(/has documents/)
    expect(await one('customers', OKORO)).toBeDefined()
  })
  it('staff delete what is their own, and not what is not', async () => {
    for (const [table, which] of [['customers', LONELY], ['items', ITEM], ['requests', REQUEST]] as const) await refused(STAFF, remove(table), [which]).rejects.toThrow(/Only the owner/)
    await as(STAFF, () => run(`insert into public.items (id, company_id, name) values ($1, $2, 'Belt')`, [id(50), ACME]))
    await as(STAFF, () => run(remove('items'), [id(50)]))
    expect(await binned()).toMatchObject([{ name: 'Belt', deleted_by_name: 'Bola' }])
  })
  it('staff undo what they just did, and nothing later or anybody else’s', async () => {
    await as(STAFF, () => run(remove('documents'), [DRAFT]))
    await db.query(`update public.bin set deleted_at = now() - interval '11 minutes'`)
    await refused(STAFF, `select public.restore_from_bin($1)`, [DRAFT]).rejects.toThrow(/Only the owner/)
    await db.query(`update public.bin set deleted_at = now()`)
    await as(STAFF, () => run(`select public.restore_from_bin($1)`, [DRAFT]))
    await as(OWNER, () => run(remove('items'), [ITEM]))
    await refused(STAFF, `select public.restore_from_bin($1)`, [ITEM]).rejects.toThrow(/Only the owner/)
  })
  it('is emptied by the owner alone, and by itself after 30 days', async () => {
    await as(OWNER, () => run(remove('requests'), [REQUEST]))
    await as(OWNER, () => run(remove('items'), [ITEM]))
    await refused(STAFF, `select public.empty_bin(false)`).rejects.toThrow(/Only the owner/)
    expect((await as(STAFF, () => run(`delete from public.bin returning 1`)).catch((cause: Error) => cause.message))).toMatch(/permission denied/)
    await db.query(`update public.bin set deleted_at = now() - interval '29 days'`)
    await as(STAFF, () => run(`select public.empty_bin(true)`))
    expect(await binned()).toHaveLength(2)
    await db.query(`update public.bin set deleted_at = now() - interval '31 days' where kind = 'requests'`)
    expect(await as(STAFF, () => run(`select public.empty_bin(true) as pictures`))).toEqual([{ pictures: [PICTURE] }])
    expect(await binned()).toHaveLength(1)
    await as(OWNER, () => run(`select public.empty_bin(false)`))
    expect(await binned()).toEqual([])
    expect((await log()).at(-1)).toMatchObject({ action: 'emptied', name: '1', who_name: 'Ada' })
  })
  it('never lets go of a picture another request uses', async () => {
    await db.query(`insert into public.requests (id, company_id, number, received_at, changed_at, pages) values ($1, $2, 'REQ-0008', now(), now(), $3)`, [id(60), ACME, JSON.stringify([{ id: 'p', assetId: PICTURE, text: '', addedAt: '' }])])
    await as(OWNER, () => run(remove('requests'), [REQUEST]))
    expect(await as(OWNER, () => run(`select public.empty_bin(false) as pictures`))).toEqual([{ pictures: [] }])
  })
  it('another business sees and touches none of it', async () => {
    await as(OWNER, () => run(remove('items'), [ITEM]))
    await as(RIVAL_OWNER, async () => {
      expect(await run('select 1 from public.bin')).toEqual([])
      expect(await run('select 1 from public.activity')).toEqual([])
      await run(`select public.restore_from_bin($1), public.empty_bin(false)`, [ITEM])
    }, RIVAL)
    expect(await binned()).toHaveLength(1)
  })
})

describe('the record of what was done', () => {
  it('is changed by nobody: not staff, the owner, the server’s key, or whoever runs the database', async () => {
    await as(OWNER, () => run(`delete from public.items where id = $1`, [ITEM]))
    const tries = [`update public.activity set who_name = 'Bola'`, `delete from public.activity`, `truncate public.activity`]
    for (const sql of [...tries, `insert into public.activity (company_id, action, kind) values ('${ACME}', 'deleted', 'items')`]) {
      for (const user of [OWNER, STAFF]) await refused(user, sql).rejects.toThrow(/permission denied/)
    }
    for (const role of ['service_role', 'none']) {
      await db.query(`set role ${role}`)
      for (const sql of tries) await expect(db.query(sql)).rejects.toThrow(/cannot be changed|permission denied/)
      await db.query('reset role')
    }
    expect(await log()).toHaveLength(1)
  })
})

describe('owner and staff', () => {
  it('only the owner says who is which, and there is always one', async () => {
    await refused(STAFF, `select public.set_role($1, 'owner')`, [STAFF]).rejects.toThrow(/Only the owner/)
    await refused(STAFF, `update public.users set role = 'owner' where id = $1`, [STAFF]).rejects.toThrow(/permission/)
    await refused(OWNER, `select public.set_role($1, 'staff')`, [OWNER]).rejects.toThrow(/always has an owner/)
    await as(OWNER, () => run(`select public.set_role($1, 'owner')`, [STAFF]))
    await as(STAFF, () => run(`select public.set_role($1, 'staff')`, [OWNER]))
    expect(await run(`select display_name, role from public.users where company_id = $1 order by 1`, [ACME])).toEqual([{ display_name: 'Ada', role: 'staff' }, { display_name: 'Bola', role: 'owner' }])
    expect((await log()).map(({ action, sort, name }) => [action, sort, name])).toEqual([['role', 'owner', 'Bola'], ['role', 'staff', 'Ada']])
  })
  it('staff cannot leave and come back as the owner, take the owner out, or bring somebody in', async () => {
    await refused(STAFF, `delete from public.users where id = $1`, [STAFF]).rejects.toThrow(/by the owner/)
    await refused(STAFF, `delete from public.users where id = $1`, [OWNER]).rejects.toThrow(/by the owner/)
    await refused(STAFF, `insert into public.users (id, company_id, role) values ($1, $2, 'owner')`, [NEW, ACME]).rejects.toThrow(/by the owner/)
    await refused(STAFF, `select public.invite_staff('x@example.com', true)`).rejects.toThrow(/Only the owner/)
  })
  it('somebody asked in says yes, as staff, and only with an address shown to be theirs', async () => {
    await db.query(`insert into auth.users (id, email) values ($1, 'New@example.com')`, [NEW])
    await as(OWNER, () => run(`select public.invite_staff(' new@Example.com ', true)`))
    const asking = () => as(NEW, () => run(`select public.business_asking() as it`))
    expect(await asking()).toEqual([{ it: null }])
    await refused(NEW, `select public.join_business($1)`, [ACME]).rejects.toThrow(/Nobody has asked/)
    await db.query(`update auth.users set email_confirmed_at = now() where id = $1`, [NEW])
    expect(await asking()).toEqual([{ it: { id: ACME, name: 'Sola Ventures' } }])
    await refused(NEW, `select public.join_business($1)`, [RIVAL]).rejects.toThrow(/Nobody has asked/)
    await as(NEW, () => run(`select public.join_business($1)`, [ACME]))
    expect(await one('users', NEW)).toMatchObject({ role: 'staff', company_id: ACME })
    expect((await run(`select raw_app_meta_data from auth.users where id = $1`, [NEW]))[0]).toMatchObject({ raw_app_meta_data: { company_id: ACME } })
    expect(await asking()).toEqual([{ it: null }])
  })
})

it('can be run twice', async () => {
  const { readFileSync } = await import('node:fs')
  await db.query(readFileSync('supabase/migrations/0045_nothing_vanishes.sql', 'utf8'))
})
