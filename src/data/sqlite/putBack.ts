/**
 * Putting a backup back (Rule #6), into a store that holds nothing yet.
 *
 * EMPTY ONLY. Two sets of records cannot be merged by a machine: both would
 * have an INV-0001, and one of them went to a customer. So this never touches
 * a record somebody has, and there is nothing it could overwrite.
 *
 * One transaction, all or nothing, each row with its pending upload like any
 * other write (§M). The ids, references, totals and frozen words go in exactly
 * as they were (Rule #5): this copies records, it does not issue anything.
 */

import { type AllRecords, RepositoryError } from '../repositories/types'
import type { Entity } from '../../sync/operations'
import { type SqlTransaction, type SqlValue, SqlError } from './driver'
import type { MutationDeps } from './mutation'
import { enqueueIn } from './queue'
import {
  allocationColumns,
  assetColumns,
  companyColumns,
  creditNoteColumns,
  customerColumns,
  documentColumns,
  expenseColumns,
  itemColumns,
  paymentColumns,
  recurrenceColumns,
  requestColumns,
  shareEventColumns,
  upsert,
} from './rows'

/** What makes a store not empty. A logo or a name is setting up, not a record. */
const HOLDS = ['customers', 'documents', 'payments', 'items', 'expenses', 'credit_notes', 'requests', 'recurrences']

export async function putBack(deps: MutationDeps, companyId: string, records: AllRecords): Promise<void> {
  const at = deps.now()
  try {
    await deps.driver.transaction(async (tx) => {
      for (const table of HOLDS) {
        if ((await tx.get(`select 1 as held from ${table} limit 1`)) !== null) {
          throw new RepositoryError('There are records here already. Nothing has been changed.')
        }
      }

      const write = async (
        table: string,
        entity: Entity,
        id: string,
        columns: Record<string, SqlValue>,
        payload: object,
        key = 'id',
      ): Promise<void> => {
        const { sql, params } = upsert(table, columns, key)
        await tx.run(sql, params)
        await enqueueIn(tx, {
          id: deps.newId('op'),
          entity,
          recordId: id,
          kind: entity === 'company' ? 'update' : 'create',
          payload: payload as Readonly<Record<string, unknown>>,
          idempotencyKey: `put-back:${entity}:${id}`,
          baseVersion: 0,
          actorId: 'local',
          deviceId: 'local',
          createdAt: at,
        })
      }
      await rows(write, tx, companyId, records)
    })
  } catch (cause) {
    if (cause instanceof SqlError) throw new RepositoryError(cause.message)
    throw cause
  }
}

type Write = (
  table: string,
  entity: Entity,
  id: string,
  columns: Record<string, SqlValue>,
  payload: object,
  key?: string,
) => Promise<void>

async function rows(write: Write, tx: SqlTransaction, companyId: string, records: AllRecords): Promise<void> {
  /** This store's own business, whatever the one that made the backup was called. */
  const ours = <T extends { companyId: string }>(row: T): T => ({ ...row, companyId })

  if (records.company !== null) {
    const company = { ...records.company, id: companyId }
    await write('companies', 'company', companyId, companyColumns(company), company)
  }
  for (const row of records.assets.map(ours)) await write('assets', 'asset', row.id, assetColumns(row), row)
  for (const row of records.customers.map(ours)) await write('customers', 'customer', row.id, customerColumns(row), row)
  for (const row of records.documents.map(ours)) await write('documents', 'document', row.id, documentColumns(row), row)
  for (const row of records.payments) {
    await write('payments', 'payment', row.id, paymentColumns(row), row)
    for (const [position, allocation] of row.allocations.entries()) {
      const { sql, params } = upsert('payment_allocations', allocationColumns(allocation, position))
      await tx.run(sql, params)
    }
  }
  for (const row of records.credits.map(ours)) await write('credit_notes', 'credit_note', row.id, creditNoteColumns(row), row)
  for (const row of records.items.map(ours)) await write('items', 'item', row.id, itemColumns(row), row)
  for (const row of records.expenses.map(ours)) await write('expenses', 'expense', row.id, expenseColumns(row), row)
  for (const row of records.shares.map(ours)) await write('share_events', 'share_event', row.id, shareEventColumns(row), row)
  for (const row of records.recurrences.map(ours)) {
    const id = row.sourceDocumentId
    await write('recurrences', 'recurrence', id, recurrenceColumns(row), row, 'source_document_id')
  }
  // Listed newest first, so written last first: rows made on one day keep their order.
  for (const row of [...records.requests].reverse().map(ours)) {
    await write('requests', 'request', row.id, requestColumns(row), row)
  }
}
