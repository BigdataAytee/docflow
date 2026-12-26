/** What stands between the owner and a surprise bill, in a real database, raced. */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { Client } from 'pg'

import { applyMigrations, connectionString, supabaseClaims } from './apply'

const [A, B] = ['aaaaaaaa-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002']
const [ADA, BEN] = ['aaaaaaaa-0000-4000-8000-0000000000a1', 'bbbbbbbb-0000-4000-8000-0000000000b1']
let db: Client
const take = async (company: string, micros: number, limit: number, on = db): Promise<string | null> =>
  (await on.query<{ month: string | null }>('select public.take_assistant_spend($1, $2, $3)::text as month', [company, micros, limit])).rows[0]?.month ?? null
const spent = async (company: string): Promise<number> =>
  Number((await db.query<{ micros: string }>('select public.assistant_spent($1) as micros', [company])).rows[0]?.micros)
const as = async (user: string, company: string): Promise<void> => {
  await db.query('reset role')
  await db.query('select set_config($1, $2, false)', [
    'request.jwt.claims',
    supabaseClaims(company, user),
  ])
  await db.query('set role authenticated')
}

beforeAll(async () => {
  db = new Client({ connectionString: connectionString() })
  await db.connect()
  await applyMigrations(db)
  await db.query('set role service_role')
  for (const [company, user] of [[A, ADA], [B, BEN]] as const) {
    await db.query("insert into public.companies (id, name, locale_region, currency) values ($1, 'A business', 'NG', 'NGN')", [company])
    await db.query("insert into public.users (id, company_id, role) values ($1, $2, 'owner')", [user, company])
  }
}, 60_000)
beforeEach(async () => {
  await db.query('reset role')
  await db.query('delete from public.assistant_spend')
  await db.query('delete from public.assistant_log')
  await db.query('set role service_role')
})
afterAll(() => db.end())

describe('the monthly limit', () => {
  it('is for every business together, and is never gone past', async () => {
    expect(await take(A, 60, 100)).toMatch(/^\d{4}-\d\d-01$/)
    expect(await take(B, 41, 100)).toBeNull()
    expect(await take(B, 40, 100)).not.toBeNull()
    expect([await spent(A), await spent(B)]).toEqual([60, 40])
    expect(await take(A, 1, 0)).toBeNull()
  })

  it('counts what a question did cost once it is known', async () => {
    const month = await take(A, 90, 100)
    await db.query('select public.settle_assistant_spend($1, $2, 90, 7)', [A, month])
    expect(await spent(A)).toBe(7)
    expect(await take(A, 93, 100)).not.toBeNull()
  })

  it('lets only what fits through when many ask at once', async () => {
    const others = await Promise.all(
      Array.from({ length: 8 }, async () => {
        const each = new Client({ connectionString: connectionString() })
        await each.connect()
        await each.query('set role service_role')
        return each
      }),
    )
    const answers = (await Promise.all(others.map((each, at) => Promise.all([take(at % 2 ? A : B, 30, 100, each), take(A, 30, 100, each)])))).flat()
    await Promise.all(others.map((each) => each.end()))
    expect(answers.filter((month) => month !== null)).toHaveLength(3)
    expect((await spent(A)) + (await spent(B))).toBe(90)
  })

  it('starts again each month', async () => {
    await db.query("insert into public.assistant_spend values ((date_trunc('month', now() at time zone 'UTC') - interval '1 month')::date, $1, 100)", [A])
    expect(await spent(A)).toBe(0)
    expect(await take(A, 100, 100)).not.toBeNull()
  })

  it('is out of reach of somebody signed in, and so is the switch', async () => {
    await as(ADA, A)
    for (const ask of [
      'select * from public.assistant_spend',
      'update public.assistant_spend set micros = 0',
      `select public.take_assistant_spend('${A}', 1, 1000000)`,
      `select public.settle_assistant_spend('${A}', '2026-12-01', 1000, 0)`,
      `insert into public.assistant_switch (company_id, enabled) values ('${A}', true)`,
      `insert into public.picture_switch (company_id, enabled) values ('${A}', true)`,
    ])
      await expect(db.query(ask), ask).rejects.toThrow(/permission denied/)
  })
})

describe('the list of what it did', () => {
  const add = "insert into public.assistant_log (did, subject_type, subject_id, label) values ('draft_created', 'document', 'd1', 'QUO-1')"
  it('is written by who did it, read by their business and nobody else', async () => {
    await as(ADA, A)
    await db.query(add)
    expect((await db.query('select company_id, user_id, label from public.assistant_log')).rows).toEqual([{ company_id: A, user_id: ADA, label: 'QUO-1' }])
    await as(BEN, B)
    expect((await db.query('select * from public.assistant_log')).rows).toEqual([])
  })
  it('cannot be changed, thinned out, or written as somebody else', async () => {
    await as(ADA, A)
    await db.query(add)
    for (const ask of [
      "update public.assistant_log set label = 'x'",
      'delete from public.assistant_log',
      `insert into public.assistant_log (company_id, did, subject_type, subject_id, label) values ('${B}', 'linked', 'document', 'd', 'x')`,
      `insert into public.assistant_log (user_id, did, subject_type, subject_id, label) values ('${BEN}', 'linked', 'document', 'd', 'x')`,
      "insert into public.assistant_log (at, did, subject_type, subject_id, label) values (now(), 'linked', 'document', 'd', 'x')",
    ])
      await expect(db.query(ask), ask).rejects.toThrow(/permission denied/)
  })
})
