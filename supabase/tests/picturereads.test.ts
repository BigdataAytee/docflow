/** The count that keeps reading online free, in a real database, raced. */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { Client } from 'pg'

import { applyMigrations, connectionString } from './apply'

let db: Client
const take = async (limit: number, on = db): Promise<number | null> =>
  (await on.query<{ used: number | null }>('select public.take_picture_read($1) as used', [limit])).rows[0]?.used ?? null
const used = async (): Promise<number> =>
  (await db.query<{ used: number }>('select public.picture_reads_used() as used')).rows[0]?.used ?? -1

beforeAll(async () => {
  db = new Client({ connectionString: connectionString() })
  await db.connect()
  await applyMigrations(db)
}, 60_000)
beforeEach(async () => {
  await db.query('reset role')
  await db.query('delete from public.picture_reads')
  await db.query('set role service_role')
})
afterAll(() => db.end())

describe('the free thousand', () => {
  it('counts up to the limit and stops there', async () => {
    expect(await used()).toBe(0)
    expect([await take(3), await take(3), await take(3), await take(3)]).toEqual([1, 2, 3, null])
    expect(await used()).toBe(3)
    await db.query('select public.give_back_picture_read()')
    expect(await used()).toBe(2)
    expect(await take(0)).toBeNull()
  })

  it('lets exactly the last one through when many ask at once', async () => {
    const others = await Promise.all(
      Array.from({ length: 8 }, async () => {
        const one = new Client({ connectionString: connectionString() })
        await one.connect()
        await one.query('set role service_role')
        return one
      }),
    )
    const answers = (await Promise.all(others.map((one) => Promise.all([take(5, one), take(5, one)])))).flat()
    await Promise.all(others.map((one) => one.end()))
    expect(answers.filter((answer) => answer !== null).sort()).toEqual([1, 2, 3, 4, 5])
    expect(await used()).toBe(5)
  })

  it('starts again each month', async () => {
    await db.query("insert into public.picture_reads values ((public.picture_month() - interval '1 month')::date, 1000)")
    expect(await used()).toBe(0)
    expect(await take(1000)).toBe(1)
  })

  it.each(['anon', 'authenticated'])('is out of reach of %s', async (role) => {
    for (const ask of [
      'select * from public.picture_reads',
      "update public.picture_reads set used = 0",
      'select public.take_picture_read(1000)',
      'select public.give_back_picture_read()',
      'select public.picture_reads_used()',
    ]) {
      await db.query('reset role')
      await db.query(`set role ${role}`)
      await expect(db.query(ask), ask).rejects.toThrow(/permission denied/)
    }
  })
})
