/**
 * The three things asked of SQLite, against the WebAssembly build of it.
 *
 * Apart from the worker so CI can run the whole repository contract through
 * the ENGINE THE BROWSER RUNS, in memory, with no browser: what is then left
 * for a real browser to prove is only that the file is still there afterwards.
 */

import { type SqlDriver, type SqlRow, type SqlTransaction, type SqlValue, SqlError, createSerialiser } from './driver'

/** The part of sqlite-wasm's `oo1.DB` this uses. */
export interface WasmDatabase {
  exec(options: {
    sql: string
    bind?: readonly SqlValue[]
    rowMode?: 'object'
    resultRows?: SqlRow[]
  }): unknown
  close(): void
}

/** One statement in, its rows out. A failure is a rejection. */
export type Ask = (sql: string, params: readonly SqlValue[]) => Promise<SqlRow[]>

export function answer(db: WasmDatabase, sql: string, params: readonly SqlValue[]): SqlRow[] {
  const rows: SqlRow[] = []
  db.exec({
    sql,
    // Binding an empty list to a statement with no parameters is an error.
    ...(params.length === 0 ? {} : { bind: params }),
    rowMode: 'object',
    resultRows: rows,
  })
  return rows
}

/** `SqlDriver` over anything that answers one statement at a time. */
export function driverOver(ask: Ask, close: () => Promise<void>): SqlDriver {
  const serialise = createSerialiser()
  const said = (sql: string, params: readonly SqlValue[] = []): Promise<SqlRow[]> =>
    ask(sql, params).catch((cause: unknown) => {
      throw new SqlError(cause instanceof Error ? cause.message : String(cause))
    })

  const tx: SqlTransaction = {
    run: async (sql, params) => void (await said(sql, params)),
    all: said,
    get: async (sql, params) => (await said(sql, params))[0] ?? null,
  }

  return {
    execute: async (sql) => void (await said(sql)),
    all: tx.all,
    get: tx.get,
    transaction<T>(body: (handle: SqlTransaction) => Promise<T>): Promise<T> {
      return serialise(async () => {
        await said('begin immediate')
        try {
          const result = await body(tx)
          await said('commit')
          return result
        } catch (cause) {
          // The engine may have rolled back already (a constraint abort does).
          // The first failure is the one the caller needs.
          await said('rollback').catch(() => undefined)
          throw cause
        }
      })
    },
    // After whatever is being written, never through the middle of it.
    close: () => serialise(close),
  }
}
