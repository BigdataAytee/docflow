/** Pictures kept somewhere else, beside ones kept in the row (ready for R2). */
import { describe, expect, it, vi } from 'vitest'

import type { FileStore } from '../files'
import { createAssetRepository } from './catalogue'

const COMPANY = '11111111-1111-1111-1111-111111111111'
const PICTURE = 'data:image/png;base64,AAAA'
type Row = Record<string, unknown>

/** One table, as much of PostgREST as this repository asks for. */
function table(rows: Row[]) {
  const from = () => {
    let found = rows
    let act = (): Row[] => found
    const ask = {
      select: () => ask,
      order: () => ask,
      limit: () => ask,
      eq: (column: string, value: unknown) => ((found = found.filter((row) => row[column] === value)), ask),
      neq: (column: string, value: unknown) => ((found = found.filter((row) => row[column] !== value)), ask),
      upsert: (row: Row) => {
        act = () => {
          const made = { id: `a${rows.length}`, ...row }
          rows.push(made)
          return [made]
        }
        return ask
      },
      delete: () => {
        act = () => {
          for (const row of found) rows.splice(rows.indexOf(row), 1)
          return found
        }
        return ask
      },
      maybeSingle: async () => ({ data: act()[0] ?? null, error: null }),
      single: async () => ({ data: act()[0] ?? null, error: null }),
      then: (done: (answer: unknown) => unknown) => Promise.resolve({ data: act(), error: null }).then(done),
    }
    return ask
  }
  return { from } as never
}

function bucket() {
  const kept = new Map<string, string>()
  const store: FileStore = {
    put: vi.fn(async (key, dataUrl) => void kept.set(key, dataUrl)),
    get: vi.fn(async (key) => kept.get(key) ?? Promise.reject(new Error('gone'))),
    remove: vi.fn(async (key) => void kept.delete(key)),
  }
  return { kept, store }
}
const asset = (kind: 'logo' | 'request_page') => ({ companyId: COMPANY, kind, dataUrl: PICTURE, createdAt: '2026-12-26T10:00:00Z' })

describe('a file store', () => {
  it('holds the picture, and the row says where it is', async () => {
    const rows: Row[] = []
    const { kept, store } = bucket()
    const made = await createAssetRepository(table(rows), store).store(asset('logo'), { idempotencyKey: 'k1' } as never)
    expect(made.dataUrl).toBe(PICTURE)
    expect([...kept]).toEqual([[`${COMPANY}/k1`, PICTURE]])
    expect(rows[0]).toMatchObject({ remote_storage_key: `${COMPANY}/k1`, bytes: 3, mime: 'image/png' })
    expect(rows[0]).not.toHaveProperty('data_url')
  })

  it('is read beside pictures kept in their rows, which stay where they are', async () => {
    const rows: Row[] = [{ id: 'old', company_id: COMPANY, kind: 'logo', data_url: 'data:,old' }]
    const { store } = bucket()
    const assets = createAssetRepository(table(rows), store)
    const made = await assets.store(asset('logo'), { idempotencyKey: 'k1' } as never)
    expect((await assets.list(COMPANY)).map(({ dataUrl }) => dataUrl)).toEqual(['data:,old', PICTURE])
    expect((await assets.get(made.id))?.dataUrl).toBe(PICTURE)
    vi.mocked(store.get).mockClear()
    expect(await assets.bytes(COMPANY)).toBe(6)
    expect(store.get).not.toHaveBeenCalled()
  })

  it('makes no row when the picture was not kept', async () => {
    const rows: Row[] = []
    const { store } = bucket()
    vi.mocked(store.put).mockRejectedValue(new Error('no answer'))
    await expect(createAssetRepository(table(rows), store).store(asset('logo'), { idempotencyKey: 'k1' } as never)).rejects.toThrow('no answer')
    expect(rows).toEqual([])
  })

  it('lets go of the picture with its row', async () => {
    const rows: Row[] = []
    const { kept, store } = bucket()
    const assets = createAssetRepository(table(rows), store)
    const made = await assets.store(asset('request_page'), { idempotencyKey: 'k1' } as never)
    await assets.discard(made.id, { idempotencyKey: 'k2' } as never)
    expect(kept.size + rows.length).toBe(0)
  })

  it('without one, everything is in the row as before', async () => {
    const rows: Row[] = []
    await createAssetRepository(table(rows)).store(asset('logo'), { idempotencyKey: 'k1' } as never)
    expect(rows[0]).toMatchObject({ data_url: PICTURE })
    expect(rows[0]).not.toHaveProperty('remote_storage_key')
  })
})
