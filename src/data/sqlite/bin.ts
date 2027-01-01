/**
 * The Bin and the activity record, on this device. What is deleted is copied
 * here in the same commit that takes it away, column for column, so it goes
 * back as it was whatever columns there are. What the tables may not have done
 * to them is said in `schema.ts`.
 */
import { type ActivityEntry, type BinEntry, type BinKind, type BinRepository, RepositoryError, calledInBin, isOver, linkId } from '../repositories'
import type { SavedPaymentLink } from '../../domain/payments/links'
import { assetsOf } from '../../domain/requests/types'
import type { SqlDriver, SqlRow, SqlTransaction, SqlValue } from './driver'
import { type MutationDeps, mutate, removedBack } from './mutation'
import { companyColumns, toCompany, toCustomer, toDocument, toExpense, toItem, toRequest, upsert } from './rows'

type Table = Exclude<BinKind, 'payment_link'>
const READ: Readonly<Record<Table, (row: SqlRow) => object>> = { documents: toDocument, customers: toCustomer, items: toItem, requests: toRequest, expenses: toExpense }
type Links = Partial<Record<'quotation_id' | 'customer_id', readonly string[]>>

const text = (value: unknown): string => (typeof value === 'string' ? value : '')
const insert = (table: string, row: Readonly<Record<string, SqlValue>>) => {
  const names = Object.keys(row)
  return { sql: `insert into ${table} (${names.join(', ')}) values (${names.map(() => '?').join(', ')})`, params: names.map((name) => row[name] ?? null) }
}

/** One line of the record. Never changed after: the table refuses it. */
export async function noted(tx: SqlTransaction, deps: MutationDeps, companyId: string, entry: Omit<ActivityEntry, 'id' | 'at' | 'by'>): Promise<void> {
  const { sql, params } = insert('activity', {
    id: deps.newId('act'), company_id: companyId, at: deps.now(), action: entry.action, kind: entry.kind, sort: entry.sort ?? null, record_id: entry.recordId ?? null, name: entry.name, reason: entry.reason ?? null,
  })
  await tx.run(sql, params)
}

async function put(tx: SqlTransaction, deps: MutationDeps, companyId: string, kind: BinKind, id: string, called: { readonly name: string; readonly sort?: string }, held: unknown, links: Links): Promise<void> {
  const { sql, params } = insert('bin', { record_id: id, company_id: companyId, kind, name: called.name, sort: called.sort ?? null, held: JSON.stringify(held), links: JSON.stringify(links), deleted_at: deps.now() })
  await tx.run(sql.replace('insert', 'insert or replace'), params)
  await noted(tx, deps, companyId, { action: 'deleted', kind, recordId: id, ...called })
}

/** Before the row is taken away, and before what points at it is told. */
export async function intoBin(tx: SqlTransaction, deps: MutationDeps, kind: Table, id: string): Promise<void> {
  const row = await tx.get(`select * from ${kind} where id = ?`, [id])
  if (row === null) return
  const record = READ[kind](row) as Readonly<Record<string, unknown>>
  const whose = await tx.get('select name from customers where id = ?', [text(record['customerId'])])
  const called = calledInBin(kind, record, () => text(whose?.['name']))
  if (called === null) return
  const links: Links = {}
  for (const column of kind === 'documents' ? (['quotation_id'] as const) : kind === 'customers' ? (['customer_id'] as const) : []) {
    links[column] = (await tx.all(`select id from requests where ${column} = ?`, [id])).map((each) => text(each['id']))
  }
  await put(tx, deps, text(row['company_id']), kind, id, called, row, links)
}

export const linkIntoBin = (tx: SqlTransaction, deps: MutationDeps, companyId: string, link: SavedPaymentLink): Promise<void> =>
  put(tx, deps, companyId, 'payment_link', linkId(link.provider), { name: link.provider }, link, {})

/** Gone for good, with the pictures nothing else uses. */
async function letGo(tx: SqlTransaction, rows: readonly SqlRow[]): Promise<void> {
  const pictures = new Set(rows.filter((row) => row['kind'] === 'requests').flatMap((row) => toRequest(JSON.parse(text(row['held'])) as SqlRow).pages.flatMap(assetsOf)))
  for (const row of rows) await tx.run('delete from bin where record_id = ?', [row['record_id'] ?? null])
  for (const id of pictures) {
    if ((await tx.get('select 1 as used from requests where instr(pages, ?) > 0', [id])) === null) await tx.run('delete from assets where id = ? and kind = ?', [id, 'request_page'])
  }
}

async function back(tx: SqlTransaction, deps: MutationDeps, companyId: string, id: string): Promise<void> {
  const row = await tx.get('select * from bin where record_id = ? and company_id = ?', [id, companyId])
  if (row === null) return
  const kind = row['kind'] as BinKind
  const held = JSON.parse(text(row['held'])) as Record<string, SqlValue>
  if (kind === 'payment_link') {
    const link = held as unknown as SavedPaymentLink
    const company = await tx.get('select * from companies where id = ?', [companyId])
    if (company === null) throw new RepositoryError(`No company ${companyId}.`)
    const now = toCompany(company)
    if (now.paymentLinks?.some(({ provider }) => provider === link.provider) === true) throw new RepositoryError('There is one there already.')
    const { sql, params } = upsert('companies', companyColumns({ ...now, paymentLinks: [...(now.paymentLinks ?? []), link] }))
    await tx.run(sql, params)
  } else {
    // Whoever it was for, if they were deleted after it, comes back with it.
    for (const [column, table] of [['customer_id', 'customers'], ['quotation_id', 'documents']] as const) {
      const other = held[column]
      if (typeof other !== 'string' || (await tx.get(`select 1 as there from ${table} where id = ?`, [other])) !== null) continue
      if (table === 'customers') await back(tx, deps, companyId, other)
      if ((await tx.get(`select 1 as there from ${table} where id = ?`, [other])) === null) held[column] = null
    }
    const { sql, params } = insert(kind, held)
    await tx.run(sql, params)
    for (const [column, ids] of Object.entries(JSON.parse(text(row['links'])) as Links)) {
      for (const other of ids ?? []) await tx.run(`update requests set ${column} = ? where id = ? and ${column} is null`, [id, other])
    }
  }
  await tx.run('delete from bin where record_id = ?', [id])
  await noted(tx, deps, companyId, { action: 'restored', kind, recordId: id, name: text(row['name']), ...(text(row['sort']) === '' ? {} : { sort: text(row['sort']) }) })
}

export function createBinRepository(driver: SqlDriver, deps: MutationDeps): BinRepository {
  const given = <K extends string>(name: K, value: unknown): { readonly [N in K]?: string } => (text(value) === '' ? {} : ({ [name]: value } as { [N in K]: string }))
  return {
    async list(companyId) {
      const rows = await driver.all('select * from bin where company_id = ? order by deleted_at desc, rowid desc', [companyId])
      const at = Date.parse(deps.now())
      const over = rows.filter((row) => isOver(text(row['deleted_at']), at))
      if (over.length > 0) await driver.transaction((tx) => letGo(tx, over))
      return rows.filter((row) => !over.includes(row)).map((row): BinEntry => ({ id: text(row['record_id']), kind: row['kind'] as BinKind, name: text(row['name']), deletedAt: text(row['deleted_at']), ...given('sort', row['sort']) }))
    },
    async restore(companyId, id, ctx) {
      await mutate<{ id: string }>(deps, ctx, { entity: 'bin', kind: 'update', recordId: (record) => record.id, write: async (tx) => (await back(tx, deps, companyId, id), { id }) }, removedBack)
    },
    async empty(companyId, ctx) {
      await mutate<{ id: string }>(
        deps,
        ctx,
        {
          entity: 'bin', kind: 'delete', recordId: (record) => record.id,
          write: async (tx) => {
            const rows = await tx.all('select * from bin where company_id = ?', [companyId])
            await letGo(tx, rows)
            if (rows.length > 0) await noted(tx, deps, companyId, { action: 'emptied', kind: 'bin', name: String(rows.length) })
            return { id: companyId }
          },
        },
        removedBack,
      )
    },
    async activity(companyId) {
      const rows = await driver.all('select * from activity where company_id = ? order by at desc, rowid desc', [companyId])
      return rows.map((row): ActivityEntry => ({
        id: text(row['id']), at: text(row['at']), action: row['action'] as ActivityEntry['action'], kind: row['kind'] as ActivityEntry['kind'], name: text(row['name']),
        ...given('sort', row['sort']), ...given('recordId', row['record_id']), ...given('reason', row['reason']),
      }))
    },
  }
}
