/**
 * The enquiry inbox, on the phone (the owner's decision of 22 Dec 2026).
 *
 * Its own module rather than another eighty lines in `repositories.ts`, which
 * is already over twice the size CLAUDE.md asks for — and for the same reason
 * documents have one: a record with a rule of its own (the number) deserves
 * the rule next to the writes that keep it.
 *
 * THE NUMBER IS MINTED INSIDE THE TRANSACTION. Not in the screen, not before
 * the write: the highest number is read and the next one written in the same
 * transaction as the row, so two requests added in the same second cannot both
 * be REQ-0013. The unique index in `schema.ts` is the floor under that, and it
 * catches what the read cannot see — a row arriving from sync with a number
 * this phone has already used.
 *
 * DELETING TAKES THE IMAGES WITH IT, in that same transaction. A request's
 * pages are screenshots of somebody's email: working material, not evidence
 * under an issued document, and the only rows in `assets` that may be removed
 * (§P). Half a delete leaves either a record pointing at pictures that are
 * gone, or pictures nothing points at — and the second kind is invisible until
 * the phone runs out of space.
 */

import { RepositoryError } from '../repositories/types'
import type { MutationContext, RequestRecord, RequestRepository } from '../repositories/types'
import { mintRequestNumber } from '../../domain/requests/numbering'
import type { SqlDriver, SqlTransaction } from './driver'
import { type MutationDeps, mutate, readBackBy } from './mutation'
import { requestColumns, toRequest, upsert } from './rows'

const requestBack = readBackBy('requests', toRequest)

/** What a delete returns: the id it removed, so a replayed key is a no-op. */
interface Removed {
  readonly id: string
}

/**
 * The next number, and the mark written in the same breath.
 *
 * Both statements are inside the caller's transaction, which is the point: a
 * mark updated after the commit is a mark that does not survive a crash
 * between the two, and the next request would then reuse a number.
 */
async function numberFor(tx: SqlTransaction, companyId: string): Promise<string> {
  const rows = await tx.all('select number from requests where company_id = ?', [companyId])
  const mark = await tx.get('select minted from request_numbers where company_id = ?', [companyId])
  const { number, minted } = mintRequestNumber({
    minted: mark === null ? 0 : Number(mark['minted'] ?? 0),
    existing: rows.map((row) => ({ number: String(row['number'] ?? '') })),
  })
  await tx.run(
    'insert into request_numbers (company_id, minted) values (?, ?) ' +
      'on conflict(company_id) do update set minted = excluded.minted',
    [companyId, minted],
  )
  return number
}

export function createRequestRepository(
  driver: SqlDriver,
  deps: MutationDeps,
): RequestRepository {
  const run = <T>(
    ctx: MutationContext,
    plan: Parameters<typeof mutate<T>>[2],
    readBack: Parameters<typeof mutate<T>>[3],
  ) => mutate<T>(deps, ctx, plan, readBack)

  return {
    async list(companyId) {
      const rows = await driver.all(
        'select * from requests where company_id = ? order by received_at desc, rowid desc',
        [companyId],
      )
      return rows.map(toRequest)
    },

    async get(companyId, id) {
      const row = await driver.get('select * from requests where id = ? and company_id = ?', [
        id,
        companyId,
      ])
      return row === null ? null : toRequest(row)
    },

    async create(request, ctx) {
      return run<RequestRecord>(
        ctx,
        {
          entity: 'request',
          kind: 'create',
          write: async (tx) => {
            const created: RequestRecord = {
              ...request,
              id: deps.newId('req'),
              number: await numberFor(tx, request.companyId),
            }
            const { sql, params } = upsert('requests', requestColumns(created))
            await tx.run(sql, params)
            return created
          },
          recordId: (record) => record.id,
        },
        requestBack,
      )
    },

    async update(id, patch, ctx) {
      return run<RequestRecord>(
        ctx,
        {
          entity: 'request',
          kind: 'update',
          write: async (tx) => {
            const row = await tx.get('select * from requests where id = ?', [id])
            if (row === null) throw new RepositoryError(`No request ${id}.`)
            const existing = toRequest(row)
            /*
             * `id`, `companyId` and `number` are never patched. A request's
             * number is its name — somebody may have written REQ-0012 on a
             * quotation — and renaming it would strand that.
             */
            const { id: _id, companyId: _companyId, number: _number, ...allowed } = patch
            const { customerId = null, ...rest } = { ...existing, ...allowed }
            const updated: RequestRecord =
              customerId === null ? rest : { ...rest, customerId }
            const { sql, params } = upsert('requests', requestColumns(updated))
            await tx.run(sql, params)
            return updated
          },
          recordId: (record) => record.id,
          baseVersion: (await driver
            .get('select version from requests where id = ?', [id])
            .then((row) => (row === null ? 0 : Number(row['version'] ?? 1)))) as number,
        },
        requestBack,
      )
    },

    async remove(id, ctx) {
      await run<Removed>(
        ctx,
        {
          entity: 'request',
          kind: 'delete',
          write: async (tx) => {
            const row = await tx.get('select * from requests where id = ?', [id])
            // Already gone is already done. A delete is the one operation
            // whose goal can be satisfied before it runs.
            if (row === null) return { id }
            for (const page of toRequest(row).pages) {
              if (page.assetId === undefined) continue
              await tx.run('delete from assets where id = ? and kind = ?', [
                page.assetId,
                'request_page',
              ])
            }
            await tx.run('delete from requests where id = ?', [id])
            return { id }
          },
          recordId: (record) => record.id,
        },
        /*
         * A replayed delete returns the same marker rather than reading the
         * row back: the row is the thing that is gone, and the generic
         * read-back would call a successful delete a corrupt store.
         */
        async (_tx, recordId) => ({ id: recordId }),
      )
    },
  }
}
