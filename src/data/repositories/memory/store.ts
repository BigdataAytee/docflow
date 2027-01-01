/**
 * In-memory repositories — what `npm run dev` runs against, and what the
 * domain tests use. Deliberately simple: they exist so the UI can be built and
 * tested before SQLite (Phase 2/3) or Supabase (Phase 5) exist, and so every
 * screen has something to render without a network.
 *
 * They honour the two contract rules for real, not approximately:
 *  · idempotency keys are remembered, so a replayed mutation returns the same
 *    record rather than creating a second one;
 *  · issued documents are rejected for edit, so a caller cannot discover the
 *    immutability rule only once it reaches SQLite.
 */

import { dataUrlBytes } from '../bytes'
import { CUSTOMER_IN_USE, ISSUED_STAYS } from '../refusals'
import {
  type AccountRepository,
  type Company,
  type CompanyRepository,
  type Customer,
  type CustomerPatch,
  type CustomerRepository,
  type DocumentRecord,
  type DocumentRepository,
  type Expense,
  type ExpenseRepository,
  type ItemRepository,
  type MutationContext,
  type Payment,
  type PaymentRepository,
  type RecurrenceRecord,
  type RecurrenceRepository,
  type Repositories,
  type CreditNoteRecord,
  type CreditNoteRepository,
  type AssetRecord,
  type AssetRepository,
  type LinkTokenRecord,
  type LinkTokenRepository,
  type SavedItem,
  type ShareEvent,
  type ShareEventRepository,
  type RequestRecord,
  type RequestRepository,
  RepositoryError,
  withDeliveryNote,
  withNothingToDeliver,
} from '../types'
import {
  type DeletionRequest,
  cancelDeletion,
  requestDeletion,
} from '../../../domain/account/deletion'
import { linkId, linksGone } from '../bin'
import { memoryBin } from './bin'
import { assertTransition, isDraft, isEvidenceSealed } from '../../../domain/documents/lifecycle'
import { reversalOf } from '../../../domain/payments/ledger'
import { mintRequestNumber } from '../../../domain/requests/numbering'
import { assetsOf } from '../../../domain/requests/types'

let counter = 0
const nextId = (prefix: string): string => `${prefix}_${(++counter).toString(36)}`

/**
 * MINTED IDS MUST NOT COLLIDE WITH SEEDED ONES.
 *
 * The counter started at zero and knew nothing about the state it was handed,
 * so the first customer added to a SEEDED store was minted `cus_1` — the id
 * the seed had already given somebody else.
 *
 * What that looked like, walked on a phone: recording a cash payment from
 * "Musa Adamu" produced a receipt made out to Okoro & Sons Ltd, and Musa's
 * balance showed Okoro's ₦1,227,012.50. The name had been stored correctly
 * and every lookup by id then found the wrong person — two customers, one id,
 * and `find` returns whichever comes first.
 *
 * Demo-only: SQLite and Supabase both mint UUIDs, so nothing an account build
 * does can produce this. But the samples app is what anybody judges the
 * product by, and it was attributing money to the wrong customer.
 *
 * Counted past every id already present rather than reset, because the store
 * is a module singleton — two of them in one process (a test file, a preview
 * with a reseed) must not hand out the same id twice either.
 */
function reserveSeededIds(state: MemoryState): void {
  const ids = [
    ...state.customers.map((row) => row.id),
    ...state.documents.map((row) => row.id),
    ...state.payments.map((row) => row.id),
    ...state.items.map((row) => row.id),
    ...state.expenses.map((row) => row.id),
    ...state.requests.map((row) => row.id),
  ]
  for (const id of ids) {
    const suffix = id.slice(id.lastIndexOf('_') + 1)
    const value = Number.parseInt(suffix, 36)
    if (Number.isFinite(value) && value > counter) counter = value
  }
}

/** Remembers what each idempotency key produced, so a retry is a no-op (§M). */
class IdempotencyLog {
  private readonly seen = new Map<string, unknown>()

  once<T>(ctx: MutationContext, produce: () => T): T {
    const existing = this.seen.get(ctx.idempotencyKey)
    if (existing !== undefined) return existing as T
    const created = produce()
    this.seen.set(ctx.idempotencyKey, created)
    return created
  }

  /** What was thrown away was never made: asking for it again makes it. */
  forget(id: string): void {
    for (const [key, made] of this.seen) if ((made as { id?: string }).id === id) this.seen.delete(key)
  }
}

export interface MemoryState {
  companies: Company[]
  customers: Customer[]
  documents: DocumentRecord[]
  payments: Payment[]
  items: SavedItem[]
  expenses: Expense[]
  shares: ShareEvent[]
  credits: CreditNoteRecord[]
  assets: AssetRecord[]
  linkTokens: LinkTokenRecord[]
  recurrences: RecurrenceRecord[]
  requests: RequestRecord[]
  /**
   * The high-water mark of each company's request numbers (§M's machinery).
   *
   * A request can be deleted, so the highest number still present is not the
   * highest ever handed out — see `mintRequestNumber`. Optional, so a fixture
   * written before this existed still type-checks and simply starts at zero.
   */
  requestNumbers?: Record<string, number>
  /** Absent until somebody asks to leave. */
  deletion?: DeletionRequest
}

export const emptyState = (): MemoryState => ({
  companies: [],
  customers: [],
  documents: [],
  payments: [],
  items: [],
  expenses: [],
  shares: [],
  credits: [],
  assets: [],
  linkTokens: [],
  recurrences: [],
  requests: [],
})

/** A present key with no value removes the field, as the other stores do. */
const patched = (current: Customer, patch: CustomerPatch): Customer => {
  const next: Record<string, unknown> = { ...current, ...patch, id: current.id }
  for (const key of Object.keys(next)) if (next[key] === undefined) delete next[key]
  return next as unknown as Customer
}

export function createMemoryRepositories(state: MemoryState = emptyState()): Repositories {
  reserveSeededIds(state)
  const log = new IdempotencyLog()
  const bin = memoryBin((id) => state.customers.find((row) => row.id === id)?.name, (ctx, work) => log.once(ctx, work))
  const scoped = <T extends { companyId: string }>(rows: T[], companyId: string): T[] =>
    rows.filter((r) => r.companyId === companyId)

  const companies: CompanyRepository = {
    async get(companyId) {
      return state.companies.find((c) => c.id === companyId) ?? null
    },
    async update(companyId, patch, ctx) {
      return log.once(ctx, () => {
        const index = state.companies.findIndex((c) => c.id === companyId)
        const current = state.companies[index]
        if (current === undefined) throw new RepositoryError(`No company ${companyId}.`)
        const updated: Company = { ...current, ...patch, id: current.id }
        for (const link of linksGone(current.paymentLinks, updated.paymentLinks)) {
          bin.keep(companyId, 'payment_link', linkId(link.provider), link, () => {
            state.companies = state.companies.map((each) => {
              if (each.id !== companyId) return each
              if (each.paymentLinks?.some(({ provider }) => provider === link.provider) === true) throw new RepositoryError('There is one there already.')
              return { ...each, paymentLinks: [...(each.paymentLinks ?? []), link] }
            })
          })
        }
        state.companies[index] = updated
        return updated
      })
    },
  }

  const customers: CustomerRepository = {
    async list(companyId) {
      return scoped(state.customers, companyId)
    },
    async get(companyId, id) {
      return scoped(state.customers, companyId).find((c) => c.id === id) ?? null
    },
    async search(companyId, query) {
      const q = query.trim().toLocaleLowerCase()
      if (q === '') return scoped(state.customers, companyId)
      return scoped(state.customers, companyId).filter((c) =>
        [c.name, c.phone, c.email, c.address]
          .filter((v): v is string => typeof v === 'string')
          .some((v) => v.toLocaleLowerCase().includes(q)),
      )
    },
    async create(customer, ctx) {
      return log.once(ctx, () => {
        const created: Customer = { ...customer, id: nextId('cus') }
        state.customers.push(created)
        return created
      })
    },
    async update(id, patch, ctx) {
      return log.once(ctx, () => {
        const index = state.customers.findIndex((c) => c.id === id)
        const current = state.customers[index]
        if (current === undefined) throw new RepositoryError(`No customer ${id}.`)
        const updated = patched(current, patch)
        state.customers[index] = updated
        return updated
      })
    },
    async remove(companyId, id, ctx) {
      log.once(ctx, () => {
        const used =
          state.documents.some((row) => row.companyId === companyId && row.customerId === id) ||
          state.payments.some((row) => row.customerId === id)
        if (used) throw new RepositoryError(CUSTOMER_IN_USE)
        const going = state.customers.find((row) => row.id === id && row.companyId === companyId)
        const theirs = new Set(state.requests.filter((row) => row.customerId === id).map((row) => row.id))
        if (going !== undefined) {
          bin.keep(companyId, 'customers', id, going, () => {
            state.customers = [...state.customers, going]
            state.requests = state.requests.map((row) => (theirs.has(row.id) && row.customerId === undefined ? { ...row, customerId: id } : row))
          })
        }
        state.customers = state.customers.filter((row) => row.id !== id || row.companyId !== companyId)
        state.requests = state.requests.map((row) => {
          if (row.customerId !== id) return row
          const { customerId: _gone, ...rest } = row
          return rest
        })
        return { id }
      })
    },
  }

  const findDocument = (id: string): { index: number; row: DocumentRecord } => {
    const index = state.documents.findIndex((d) => d.id === id)
    const row = state.documents[index]
    if (row === undefined) throw new RepositoryError(`No document ${id}.`)
      return { index, row }
  }

  const documents: DocumentRepository = {
    async listByType(companyId, type) {
      return scoped(state.documents, companyId).filter((d) => d.type === type)
    },
    async get(companyId, id) {
      return scoped(state.documents, companyId).find((d) => d.id === id) ?? null
    },
    async search(companyId, query) {
      const q = query.trim().toLocaleLowerCase()
      if (q === '') return scoped(state.documents, companyId)
      return scoped(state.documents, companyId).filter((d) =>
        [d.type, d.issuedReference, d.frozenLabels?.printedTitle]
          .filter((v): v is string => typeof v === 'string')
          .some((v) => v.toLocaleLowerCase().includes(q)),
      )
    },
    async createDraft(draft, ctx) {
      return log.once(ctx, () => {
        const created: DocumentRecord = {
          ...draft,
          id: nextId('doc'),
          issuedReference: null,
          frozenLabels: null,
        }
        state.documents.push(created)
        return created
      })
    },
    async updateDraft(id, patch, ctx) {
      return log.once(ctx, () => {
        const { index, row } = findDocument(id)
        if (!isDraft(row.status)) {
          throw new RepositoryError(
            `${row.type} ${id} is issued and immutable — correct it by void, credit note or reissue (v6 §C).`,
          )
        }
        const updated = {
          ...row,
          ...patch,
          id: row.id,
          issuedReference: row.issuedReference,
          frozenLabels: row.frozenLabels,
        }
        state.documents[index] = updated
        return updated
      })
    },
    async discardDraft(id, ctx) {
      log.once(ctx, () => {
        const row = state.documents.find((document) => document.id === id)
        // Already gone is already done.
        if (row === undefined) return { id }
        if (!isDraft(row.status)) throw new RepositoryError(ISSUED_STAYS)
        log.forget(id)
        const answers = new Set(state.requests.filter((request) => request.quotationId === id).map((request) => request.id))
        bin.keep(row.companyId, 'documents', id, row, () => {
          state.documents = [...state.documents, row]
          state.requests = state.requests.map((request) => (answers.has(request.id) && request.quotationId === undefined ? { ...request, quotationId: id } : request))
        })
        state.documents = state.documents.filter((document) => document.id !== id)
        state.requests = state.requests.map((request) => {
          if (request.quotationId !== id) return request
          const { quotationId: _gone, ...rest } = request
          return rest
        })
        return { id }
      })
    },
    async attachDeliveryPhoto(id, assetId, ctx) {
      return log.once(ctx, () => {
        const { index, row } = findDocument(id)
        if (isEvidenceSealed(row.type, row.status)) {
          throw new RepositoryError(
            `${row.type} ${id} is already signed for. Delivery evidence cannot be altered once captured (v6 §P).`,
          )
        }
        if (isDraft(row.status)) {
          throw new RepositoryError(
            `${row.type} ${id} has not been issued; there is nothing to be evidence of yet.`,
          )
        }
        const updated: DocumentRecord = { ...row, deliveryPhotoAssetId: assetId }
        state.documents[index] = updated
        return updated
      })
    },
    async signDelivery(id, evidence, ctx) {
      return log.once(ctx, () => {
        const { index, row } = findDocument(id)
        if (isEvidenceSealed(row.type, row.status)) {
          throw new RepositoryError(
            `${row.type} ${id} is already signed for. Delivery evidence cannot be altered once captured (v6 §P).`,
          )
        }
        // The lifecycle has the final say on whether this document can reach
        // delivered at all — a draft cannot, and neither can a void one.
        assertTransition(row.type, row.status, 'delivered')
        const updated: DocumentRecord = {
          ...row,
          ...evidence,
          // One write: the mark, the signer, the moment and the status land
          // together or not at all (§P).
          status: 'delivered',
        }
        state.documents[index] = updated
        return updated
      })
    },
    async issue(id, issued, ctx) {
      return log.once(ctx, () => {
        const { index, row } = findDocument(id)
        assertTransition(row.type, row.status, 'issued')
        const updated: DocumentRecord = {
          ...row,
          status: 'issued',
          issuedReference: issued.reference,
          frozenLabels: issued.frozenLabels,
          totalMinor: issued.totalMinor,
          ...(issued.stillToFollow === undefined ? {} : { stillToFollow: issued.stillToFollow }),
        }
        state.documents[index] = updated
        return updated
      })
    },
    async noteDelivery(id, lineId, note, ctx) {
      return log.once(ctx, () => {
        const { index, row } = findDocument(id)
        const updated = withDeliveryNote(row, lineId, note)
        state.documents[index] = updated
        return updated
      })
    },
    async setNothingToDeliver(id, nothing, ctx) {
      return log.once(ctx, () => {
        const { index, row } = findDocument(id)
        const updated = withNothingToDeliver(row, nothing)
        state.documents[index] = updated
        return updated
      })
    },
    async transition(id, to, ctx) {
      return log.once(ctx, () => {
        const { index, row } = findDocument(id)
        assertTransition(row.type, row.status, to)
        const isCancelled = to === 'void'
        const updated: DocumentRecord = { ...row, status: to, ...(isCancelled ? { cancelledAt: new Date().toISOString(), ...(ctx.reason === undefined ? {} : { cancelReason: ctx.reason }) } : {}) }
        if (isCancelled && !isDraft(row.status)) {
          bin.note(row.companyId, { action: 'cancelled', kind: 'documents', sort: row.type, recordId: id, name: row.issuedReference ?? '', ...(ctx.reason === undefined ? {} : { reason: ctx.reason }) })
        }
        state.documents[index] = updated
        return updated
      })
    },
  }

  const payments: PaymentRepository = {
    async listForCompany(companyId) {
      // A payment is scoped by the customer it belongs to — the ledger type
      // carries no companyId of its own, and duplicating it would give two
      // places to disagree.
      const customerIds = new Set(scoped(state.customers, companyId).map((c) => c.id))
      return state.payments.filter((p) => customerIds.has(p.customerId))
    },
    async listForInvoice(companyId, invoiceId) {
      const owned = scoped(state.documents, companyId).some((d) => d.id === invoiceId)
      if (!owned) return []
      return state.payments.filter((p) =>
        p.allocations.some((a) => a.invoiceId === invoiceId),
      )
    },
    async record(payment, ctx) {
      return log.once(ctx, () => {
        const id = nextId('pay')
        // The allocations arrive built against the caller's local handle — the
        // real id is minted here, so they are re-stamped here too. Left alone,
        // every allocation would name a payment that does not exist: harmless
        // in memory, a broken foreign key the moment this is SQLite (§E).
        const created: Payment = {
          ...payment,
          id,
          allocations: payment.allocations.map((allocation) => ({
            ...allocation,
            id: `${id}:${allocation.invoiceId}`,
            paymentId: id,
          })),
        }
        state.payments.push(created)
        return created
      })
    },
    async reverse(paymentId, ctx) {
      return log.once(ctx, () => {
        const original = state.payments.find((p) => p.id === paymentId)
        if (original === undefined) throw new RepositoryError(`No payment ${paymentId}.`)
        const reversal = reversalOf(original, nextId('pay'), new Date().toISOString())
        state.payments.push(reversal)
        const bill = state.documents.find((row) => row.id === original.allocations[0]?.invoiceId)
        const whose = bill?.companyId ?? state.customers.find((row) => row.id === original.customerId)?.companyId ?? state.companies[0]?.id ?? ''
        bin.note(whose, { action: 'cancelled', kind: 'payments', recordId: paymentId, name: bill?.issuedReference ?? '', ...(ctx.reason === undefined ? {} : { reason: ctx.reason }) })
        return reversal
      })
    },
  }

  const items: ItemRepository = {
    async list(companyId) {
      return scoped(state.items, companyId)
    },
    async suggest(companyId, prefix) {
      const p = prefix.trim().toLocaleLowerCase()
      if (p === '') return []
      return scoped(state.items, companyId).filter((i) =>
        i.name.toLocaleLowerCase().startsWith(p),
      )
    },
    async remember(item, ctx) {
      return log.once(ctx, () => {
        const existing = state.items.find(
          (i) => i.companyId === item.companyId && i.name.toLocaleLowerCase() === item.name.toLocaleLowerCase(),
        )
        if (existing !== undefined) {
          const updated: SavedItem = {
            ...existing,
            ...item,
            id: existing.id,
            timesUsed: existing.timesUsed + 1,
          }
          state.items[state.items.indexOf(existing)] = updated
          return updated
        }
        const created: SavedItem = { ...item, id: nextId('itm'), timesUsed: 1 }
        state.items.push(created)
        return created
      })
    },
    async remove(id, ctx) {
      log.once(ctx, () => {
        const going = state.items.find((row) => row.id === id)
        if (going !== undefined) bin.keep(going.companyId, 'items', id, going, () => void state.items.push(going))
        state.items = state.items.filter((row) => row.id !== id)
        return { id }
      })
    },
  }

  const expenses: ExpenseRepository = {
    async list(companyId) {
      return scoped(state.expenses, companyId)
    },
    async create(expense, ctx) {
      return log.once(ctx, () => {
        const created: Expense = { ...expense, id: nextId('exp') }
        state.expenses.push(created)
        return created
      })
    },
    async replace(expense, ctx) {
      return log.once(ctx, () => {
        const index = state.expenses.findIndex((row) => row.id === expense.id)
        if (index === -1) throw new RepositoryError(`No expense ${expense.id}.`)
        state.expenses[index] = expense
        return expense
      })
    },
    async remove(id, ctx) {
      log.once(ctx, () => {
        const going = state.expenses.find((row) => row.id === id)
        if (going !== undefined) bin.keep(going.companyId, 'expenses', id, going, () => void state.expenses.push(going))
        state.expenses = state.expenses.filter((row) => row.id !== id)
        return { id }
      })
    },
  }

  const recurrences: RecurrenceRepository = {
    async list(companyId) {
      return scoped(state.recurrences, companyId)
    },
    async start(recurrence, ctx) {
      return log.once(ctx, () => {
        // One schedule per document: switching Repeat on for one that already
        // has a schedule REPLACES it rather than adding a second, and
        // re-starting a stopped one drops `endedOn` — a row that still said it
        // ended while the toggle said it was on would be read by `catchUp` as
        // ended, and quietly produce nothing.
        const index = state.recurrences.findIndex(
          (row) => row.sourceDocumentId === recurrence.sourceDocumentId,
        )
        if (index === -1) state.recurrences.push(recurrence)
        else state.recurrences[index] = recurrence
        return recurrence
      })
    },
    async stop(companyId, sourceDocumentId, on, ctx) {
      return log.once(ctx, () => {
        const index = state.recurrences.findIndex(
          (row) => row.sourceDocumentId === sourceDocumentId && row.companyId === companyId,
        )
        const current = state.recurrences[index]
        if (current === undefined) {
          throw new RepositoryError(`No repeat on document ${sourceDocumentId}.`)
        }
        const stopped: RecurrenceRecord = { ...current, endedOn: on }
        state.recurrences[index] = stopped
        return stopped
      })
    },
  }

  const shares: ShareEventRepository = {
    async list(companyId) {
      return scoped(state.shares, companyId)
    },
    async listForDocument(companyId, documentId) {
      return scoped(state.shares, companyId).filter((event) => event.recordId === documentId)
    },
    async record(event, ctx) {
      // Append-only (§E audit_log): no update, no delete, and a replayed key
      // returns the event already written rather than a second one.
      return log.once(ctx, () => {
        const created: ShareEvent = { ...event, id: nextId('shr') }
        state.shares.push(created)
        return created
      })
    },
  }

  const credits: CreditNoteRepository = {
    async list(companyId) {
      return scoped(state.credits, companyId)
    },
    async listForInvoice(companyId, invoiceId) {
      return scoped(state.credits, companyId).filter((note) => note.invoiceId === invoiceId)
    },
    async issue(note, ctx) {
      // Append-only: an issued credit note is immutable, and correcting one
      // means issuing another (Rule #5).
      return log.once(ctx, () => {
        const created: CreditNoteRecord = { ...note, id: nextId('crn') }
        state.credits.push(created)
        return created
      })
    },
  }

  const linkTokens: LinkTokenRepository = {
    async get(companyId, documentId) {
      return (
        scoped(state.linkTokens, companyId).find((row) => row.documentId === documentId) ?? null
      )
    },
    async mint(token, ctx) {
      return log.once(ctx, () => {
        // One live token per document: a second link would mean two ways in
        // and only one of them revocable (§P).
        const existing = state.linkTokens.findIndex(
          (row) => row.documentId === token.documentId,
        )
        const created: LinkTokenRecord = { ...token }
        if (existing >= 0) state.linkTokens[existing] = created
        else state.linkTokens.push(created)
        return created
      })
    },
  }

  const assets: AssetRepository = {
    async list(companyId) {
      return scoped(state.assets, companyId)
    },
    async listDrawn(companyId) {
      return scoped(state.assets, companyId).filter((asset) => asset.kind !== 'request_page')
    },
    async bytes(companyId) {
      return scoped(state.assets, companyId).reduce((total, { dataUrl }) => total + dataUrlBytes(dataUrl), 0)
    },
    async get(id) {
      return state.assets.find((asset) => asset.id === id) ?? null
    },
    async store(asset, ctx) {
      // No update. An asset behind an issued document is evidence (§P) —
      // drawing again makes a new one rather than editing this one.
      return log.once(ctx, () => {
        const created: AssetRecord = { ...asset, id: nextId('ast') }
        state.assets.push(created)
        return created
      })
    },
    async discard(id, ctx) {
      log.once(ctx, () => {
        const index = state.assets.findIndex((asset) => asset.id === id)
        if (index === -1) return null
        const asset = state.assets[index]
        // The narrow exception, checked here rather than trusted: everything
        // else in this table is evidence or identity under something already
        // handed to a customer.
        if (asset?.kind !== 'request_page') {
          throw new RepositoryError('Only a request page may be discarded (§P).')
        }
        state.assets.splice(index, 1)
        return null
      })
    },
  }

  /* ------------------------------------------------------------- requests */

  const requests: RequestRepository = {
    async list(companyId) {
      return scoped(state.requests, companyId)
    },
    async get(companyId, id) {
      return (
        state.requests.find((request) => request.id === id && request.companyId === companyId) ??
        null
      )
    },
    async create(request, ctx) {
      return log.once(ctx, () => {
        // ONE PAST THE HIGHEST, read here rather than passed in: the number is
        // the store's business, so no screen can hand out a duplicate.
        const marks = (state.requestNumbers ??= {})
        const { number, minted } = mintRequestNumber({
          minted: marks[request.companyId] ?? 0,
          existing: scoped(state.requests, request.companyId),
        })
        marks[request.companyId] = minted
        const created: RequestRecord = { ...request, id: nextId('req'), number }
        state.requests.push(created)
        return created
      })
    },
    async update(id, patch, ctx) {
      return log.once(ctx, () => {
        const index = state.requests.findIndex((request) => request.id === id)
        const existing = index === -1 ? undefined : state.requests[index]
        if (existing === undefined) throw new RepositoryError(`No request ${id}.`)
        // `number`, `id` and `companyId` are not patchable: a request's number
        // is its name, and renaming it would strand anything written down.
        const { id: _id, companyId: _companyId, number: _number, ...allowed } = patch
        const { customerId = null, ...rest } = { ...existing, ...allowed }
        const updated: RequestRecord =
          customerId === null ? rest : { ...rest, customerId }
        state.requests[index] = updated
        return updated
      })
    },
    async remove(id, ctx) {
      log.once(ctx, () => {
        const index = state.requests.findIndex((request) => request.id === id)
        const existing = index === -1 ? undefined : state.requests[index]
        if (existing === undefined) return null
        // Its images wait with it, and go with it for good.
        bin.keep(existing.companyId, 'requests', id, existing, () => void state.requests.push(existing), () => {
          const used = new Set<string | undefined>(state.requests.flatMap((request) => request.pages.flatMap(assetsOf)))
          const ids = new Set<string | undefined>(existing.pages.flatMap(assetsOf))
          state.assets = state.assets.filter((asset) => !ids.has(asset.id) || used.has(asset.id))
        })
        state.requests.splice(index, 1)
        return null
      })
    },
  }

  /**
   * Ending the account, in memory.
   *
   * The RULES are the domain module's, called here rather than restated: the
   * demo and the deployed app must agree about who may ask and how long the
   * window is, and the only way to be sure is for both to call the same
   * function. The server checks them AGAIN in `0017_account_deletion.sql`,
   * because a rule checked only in the client is a suggestion.
   */
  const account: AccountRepository = {
    async lifecycle(companyId) {
      const request = state.deletion
      return request !== undefined && request.companyId === companyId
        ? { state: 'scheduled', request }
        : { state: 'active' }
    },
    async request(input) {
      const outcome = requestDeletion({
        ...input,
        lifecycle: await account.lifecycle(input.companyId),
        now: new Date(),
      })
      if (outcome.ok) state.deletion = outcome.value
      return outcome
    },
    async cancel(companyId, role) {
      const outcome = cancelDeletion(await account.lifecycle(companyId), role)
      if (outcome.ok) delete state.deletion
      return outcome
    },
  }

  return {
    publicPages: true,
    async putBack(companyId, records) {
      const ours = <T extends { companyId: string }>(rows: readonly T[]): T[] =>
        rows.map((row) => ({ ...row, companyId }))
      const { customers, documents, payments, items, expenses, credits, requests, recurrences } = state
      const held = [customers, documents, payments, items, expenses, credits, requests, recurrences]
      if (held.some((rows) => rows.length > 0)) {
        throw new RepositoryError('There are records here already. Nothing has been changed.')
      }
      if (records.company !== null) {
        state.companies = [
          ...state.companies.filter((row) => row.id !== companyId),
          { ...records.company, id: companyId },
        ]
      }
      state.customers = ours(records.customers)
      state.documents = ours(records.documents)
      state.payments = [...records.payments]
      state.items = ours(records.items)
      state.expenses = ours(records.expenses)
      state.shares = ours(records.shares)
      state.credits = ours(records.credits)
      state.assets = [...state.assets, ...ours(records.assets)]
      state.requests = ours(records.requests)
      state.recurrences = ours(records.recurrences)
      reserveSeededIds(state)
    },
    account,
    companies,
    customers,
    documents,
    recurrences,
    payments,
    items,
    expenses,
    shares,
    credits,
    assets,
    linkTokens,
    requests,
    bin: bin.repository,
  }
}
