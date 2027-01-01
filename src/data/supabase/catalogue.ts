/**
 * The append-only and catalogue repositories over Supabase (§E, §L2, §P).
 *
 * Six contracts that share one shape — a company-scoped list and a single
 * write — grouped here rather than split into six files of twenty lines.
 * What they do NOT share is why the write is once-only, and that difference
 * is the whole content of this file:
 *
 *  · **items** builds itself from what gets typed (§L2), so `remember` is an
 *    upsert on the NAME, not an insert. Saying "cement" twice must raise a
 *    count, not make a second catalogue entry.
 *  · **expenses** are ordinary records; a retry must not double the money out.
 *  · **shares, credits** are append-only by their nature (§E, Rule #5): a
 *    handoff happened, a correction was issued, and nothing later can un-do
 *    either. There is no update and no delete on them anywhere.
 *  · **assets** are immutable because they are evidence (§P). If the image
 *    behind an issued document could be replaced, every PDF already shared
 *    under it would change meaning. Drawing again makes a NEW asset.
 *  · **linkTokens** are the one write that deliberately DESTROYS something:
 *    minting replaces the document's live token, which is also how an owner
 *    revokes a link they sent by mistake.
 */

import type { FileStore } from '../files'
import { dataUrlBytes } from '../repositories/bytes'
import type { SupabaseClient } from '@supabase/supabase-js'

import {
  type AssetRecord,
  type AssetRepository,
  type CreditNoteRepository,
  type ExpenseRepository,
  type ItemRepository,
  type LinkTokenRepository,
  type News,
  type ShareEventRepository,
  type RequestRepository,
  RepositoryError,
} from '../repositories'
import {
  type Row,
  fromAsset,
  fromCreditNote,
  fromExpense,
  fromItem,
  fromLinkToken,
  fromShareEvent,
  toAsset,
  toCreditNote,
  toExpense,
  toItem,
  toLinkToken,
  toShareEvent,
  toRequest,
  fromRequest,
} from './rows'
import { insertOnce, orThrow } from './mutate'
import { assetsOf, type RequestPage } from '../../domain/requests/types'
import { mintRequestNumber } from '../../domain/requests/numbering'

/** One company's rows from one table, mapped, or a named failure. */
async function listOf<T>(
  db: SupabaseClient,
  table: string,
  companyId: string,
  map: (row: Row) => T,
  refine?: (request: ReturnType<ReturnType<SupabaseClient['from']>['select']>) => unknown,
): Promise<T[]> {
  const base = db.from(table).select('*').eq('company_id', companyId)
  const { data, error } = (await (refine === undefined ? base : refine(base))) as {
    data: Row[] | null
    error: { message: string } | null
  }
  if (error !== null) throw new RepositoryError(`Could not list ${table}: ${error.message}`)
  return (data ?? []).map(map)
}

export function createItemRepository(db: SupabaseClient): ItemRepository {
  return {
    list: (companyId) =>
      listOf(db, 'items', companyId, toItem, (request) =>
        // Most used first: the catalogue's job is to put the thing being
        // typed within one tap (§L2), and that is the thing typed most.
        request.order('times_used', { ascending: false }).order('name'),
      ),

    async suggest(companyId, prefix) {
      const p = prefix.trim()
      // An empty prefix suggests NOTHING — unlike search, which shows
      // everything. A suggestion list that fills up before a key is pressed
      // is a menu, and §L2 asks for a shortcut.
      if (p === '') return []
      return listOf(db, 'items', companyId, toItem, (request) =>
        request
          // `ilike` with a trailing wildcard only: a prefix match, not a
          // contains. "ce" offers cement, never "office chair".
          .ilike('name', `${p.replace(/[,()\\*%]/g, ' ')}%`)
          .order('times_used', { ascending: false })
          .order('name'),
      )
    },

    async remember(item, ctx) {
      // §L2: the catalogue builds itself from what gets typed. So this is an
      // upsert on the NAME — saying "cement" twice raises a count rather than
      // making a second entry — and the count is incremented in the database
      // rather than read-then-written, so two devices remembering the same
      // item at once cannot each write `times_used = 1`.
      const { data, error } = await db.rpc('remember_item', {
        p_idempotency_key: ctx.idempotencyKey,
        p_item: fromItem(item),
      })
      if (error !== null) {
        throw new RepositoryError(`Could not save the item: ${error.message}`)
      }
      return toItem(data as Row)
    },

    async remove(id) {
      const removed = await db.from('items').delete().eq('id', id)
      if (removed.error !== null) {
        throw new RepositoryError(`Could not delete the item: ${removed.error.message}`)
      }
    },
  }
}

export function createExpenseRepository(db: SupabaseClient): ExpenseRepository {
  return {
    list: (companyId) =>
      listOf(db, 'expenses', companyId, toExpense, (request) =>
        request.order('spent_on', { ascending: false }).order('id', { ascending: false }),
      ),

    async create(expense, ctx) {
      return toExpense(await insertOnce(db, 'expenses', expense.companyId, ctx, fromExpense(expense)))
    },

    async replace(expense) {
      // Every column, so one that was cleared is cleared. A replay writes the
      // same values, so it needs no key.
      const written = await db
        .from('expenses')
        .update({ category: null, photo_asset_id: null, ...fromExpense(expense) })
        .eq('id', expense.id)
        .select()
        .maybeSingle()
      if (written.error !== null || written.data === null) {
        throw new RepositoryError(`Could not save the expense: ${written.error?.message ?? 'it is gone'}`)
      }
      return toExpense(written.data as Row)
    },

    async remove(id) {
      const removed = await db.from('expenses').delete().eq('id', id)
      if (removed.error !== null) {
        throw new RepositoryError(`Could not delete the expense: ${removed.error.message}`)
      }
    },
  }
}

export function createShareEventRepository(db: SupabaseClient): ShareEventRepository {
  const order = (request: { order: (column: string, options: object) => unknown }) =>
    request.order('at', { ascending: false })

  return {
    list: (companyId) =>
      listOf(db, 'audit_log', companyId, toShareEvent, (request) =>
        // Only the share actions. `audit_log` carries every action a company
        // takes, and a share list that quietly included issues and voids
        // would be a different thing than it says it is.
        order(request.in('action', ['shared', 'share_dismissed', 'share_failed'])),
      ),

    listForDocument: (companyId, documentId) =>
      listOf(db, 'audit_log', companyId, toShareEvent, (request) =>
        order(
          request
            .in('action', ['shared', 'share_dismissed', 'share_failed'])
            .eq('record_id', documentId),
        ),
      ),

    async record(event, ctx) {
      return toShareEvent(
        await insertOnce(db, 'audit_log', event.companyId, ctx, fromShareEvent(event)),
      )
    },
  }
}

export function createCreditNoteRepository(db: SupabaseClient): CreditNoteRepository {
  return {
    list: (companyId) =>
      listOf(db, 'credit_notes', companyId, toCreditNote, (request) =>
        request.order('issued_at', { ascending: false }).order('id', { ascending: false }),
      ),

    listForInvoice: (companyId, invoiceId) =>
      listOf(db, 'credit_notes', companyId, toCreditNote, (request) =>
        request.eq('invoice_id', invoiceId).order('issued_at', { ascending: false }),
      ),

    async issue(note, ctx) {
      return toCreditNote(
        await insertOnce(db, 'credit_notes', note.companyId, ctx, fromCreditNote(note)),
      )
    },
  }
}

const MOST_NAMED = 100

/**
 * Rows that carry pictures, without fetching the ones already on the device:
 * a list of marks first, then whatever has a new one (owner, 28 Dec 2026).
 */
async function newsOf<T extends { readonly id: string }>(
  db: SupabaseClient,
  table: string,
  companyId: string,
  marks: readonly string[],
  known: ReadonlyMap<string, string>,
  narrowed: Parameters<typeof listOf>[4],
  whole: (row: Row) => T | Promise<T>,
): Promise<News<T>> {
  const markOf = (row: Row): readonly [string, string] => [String(row['id']), marks.map((mark) => String(row[mark] ?? '')).join(' ')]
  if (known.size === 0) {
    const rows = await listOf(db, table, companyId, (row) => row, narrowed)
    return { all: rows.map(markOf), fresh: await Promise.all(rows.map(whole)) }
  }
  const listed = await narrowed?.(db.from(table).select(['id', ...marks].join(', ')).eq('company_id', companyId) as never)
  const all = (orThrow(`Could not list ${table}`, listed as never) as Row[]).map(markOf)
  const wanted = all.flatMap(([id, now]) => (known.get(id) === now ? [] : [id]))
  if (wanted.length === 0) return { all, fresh: [] }
  // Too many to name in one address.
  if (wanted.length > MOST_NAMED) return newsOf(db, table, companyId, marks, new Map(), narrowed, whole)
  // The marks of the rows as they came, which may be newer than the list's.
  const rows = await listOf(db, table, companyId, (row) => row, (request) => request.in('id', wanted))
  const later = new Map(rows.map(markOf))
  return { all: all.map(([id, now]) => [id, later.get(id) ?? now] as const), fresh: await Promise.all(rows.map(whole)) }
}

/** `files` is where the pictures go. Left out, they are kept in the row. */
export function createAssetRepository(db: SupabaseClient, files?: FileStore): AssetRepository {
  const keyOf = (row: Row): string | null => (typeof row['remote_storage_key'] === 'string' ? row['remote_storage_key'] : null)

  /** A row says where its own picture is, so both kinds are read side by side. */
  const whole = async (row: Row): Promise<AssetRecord> => {
    const key = keyOf(row)
    if (key === null) return toAsset(row)
    if (files === undefined) throw new RepositoryError(`Asset ${String(row['id'])} is in a file store this build does not have.`)
    return { ...toAsset(row), dataUrl: await files.get(key) }
  }
  const rows = (companyId: string, drawnOnly: boolean): Promise<Row[]> =>
    listOf(
      db,
      'assets',
      companyId,
      (row) => row,
      (request) => (drawnOnly ? request.neq('kind', 'request_page') : request).order('created_at', { ascending: false }),
    )
  return {
    // Never changed once kept, so its id is its mark.
    news: (companyId, known) => newsOf(db, 'assets', companyId, [], known, (request) => request.neq('kind', 'request_page').order('created_at', { ascending: false }), whole),
    listDrawn: async (companyId) => Promise.all((await rows(companyId, true)).map(whole)),
    // From the rows alone: finding out how much there is must not fetch it.
    bytes: async (companyId) =>
      (await rows(companyId, false)).reduce((total, row) => total + (keyOf(row) === null ? dataUrlBytes(toAsset(row).dataUrl) : Number(row['bytes'] ?? 0)), 0),
    list: async (companyId) => Promise.all((await rows(companyId, false)).map(whole)),

    async get(id) {
      // By id alone, and no company filter: RLS scopes it (§P), and an asset
      // is fetched by a document that already named it.
      const found = await db.from('assets').select('*').eq('id', id).maybeSingle()
      if (found.error !== null) {
        throw new RepositoryError(`Could not read asset ${id}: ${found.error.message}`)
      }
      return found.data === null ? null : whole(found.data as Row)
    },

    async store(asset, ctx) {
      // No update anywhere in this repository, and that is not tidiness: a
      // signature behind an issued document is evidence (§P).
      if (files === undefined) return toAsset(await insertOnce(db, 'assets', asset.companyId, ctx, fromAsset(asset)))
      // The picture first: a row must never name one that is not there. The key
      // is the save's own, so trying again after a lost answer keeps one copy.
      const key = `${asset.companyId}/${ctx.idempotencyKey}`
      await files.put(key, asset.dataUrl)
      const { data_url: _kept, ...row } = fromAsset(asset)
      const mime = /^data:([^;,]+)/.exec(asset.dataUrl)?.[1]
      const kept = await insertOnce(db, 'assets', asset.companyId, ctx, {
        ...row,
        remote_storage_key: key,
        bytes: dataUrlBytes(asset.dataUrl),
        ...(mime === undefined ? {} : { mime }),
        upload_state: 'uploaded',
      })
      return { ...toAsset(kept), dataUrl: asset.dataUrl }
    },

    async discard(id) {
      // The one deletable kind, named in the statement rather than checked
      // beforehand: an id that turns out to be a signature deletes nothing,
      // and then says so rather than reporting a success it did not have.
      const removed = await db
        .from('assets')
        .delete()
        .eq('id', id)
        .eq('kind', 'request_page')
        .select()
      if (removed.error !== null) {
        throw new RepositoryError(`Could not discard asset ${id}: ${removed.error.message}`)
      }
      const [gone] = (removed.data ?? []) as Row[]
      if (gone === undefined) {
        throw new RepositoryError('Only a request page may be discarded (§P).')
      }
      const key = keyOf(gone)
      if (key !== null) await files?.remove(key)
    },
  }
}

export function createLinkTokenRepository(db: SupabaseClient): LinkTokenRepository {
  return {
    async get(_companyId, documentId) {
      const found = await db
        .from('document_signing_tokens')
        .select('*')
        .eq('document_id', documentId)
        .maybeSingle()
      if (found.error !== null) {
        throw new RepositoryError(`Could not read the link token: ${found.error.message}`)
      }
      return found.data === null ? null : toLinkToken(found.data as Row)
    },

    async mint(token) {
      // One live token per document, enforced by the PRIMARY KEY: the table is
      // keyed on `document_id`, so an upsert replaces rather than adds. A
      // second row would mean two ways in and only one of them revocable (§P).
      //
      // Replacing also resets `consumed_at` to null, which is the point —
      // this IS how an owner revokes a link they sent by mistake, and a
      // stale consumed stamp would leave the new link born dead.
      //
      // No idempotency key: the table has none, and needs none. Minting is
      // idempotent in the only sense that matters here — the document ends up
      // with exactly one live token whether this runs once or five times. A
      // key would have to make a REPLAY a no-op, which is precisely wrong:
      // each mint is a deliberate revocation of the last.
      return toLinkToken(
        orThrow(
          'Could not mint the link token',
          await db
            .from('document_signing_tokens')
            .upsert({ ...fromLinkToken(token), consumed_at: null }, { onConflict: 'document_id' })
            .select()
            .maybeSingle(),
        ),
      )
    },
  }
}

/**
 * The enquiry inbox, server side (0034_requests.sql).
 *
 * THE NUMBER IS STILL MINTED BY THE WRITER, as it is on the device: read what
 * exists, go one past the highest. Two phones can race — the unique index on
 * (company_id, number) decides, and the loser's insert fails rather than
 * quietly becoming a second REQ-0013.
 *
 * `remove` deletes the request; its page images wait in the Bin with it. They are
 * `assets` rows of kind `request_page`, the one kind this build ever deletes:
 * a screenshot of somebody's email is working material, not evidence under an
 * issued document (§P).
 */
export function createRequestRepository(db: SupabaseClient): RequestRepository {
  return {
    // Every write leaves its own key on the row. The other two the database
    // takes away by itself, when a quotation or a customer is deleted.
    news: (companyId, known) =>
      newsOf(db, 'requests', companyId, ['idempotency_key', 'quotation_id', 'customer_id'], known, (request) => request.order('received_at', { ascending: false }).order('id', { ascending: false }), toRequest),
    list: (companyId) =>
      listOf(db, 'requests', companyId, toRequest, (request) =>
        request.order('received_at', { ascending: false }).order('id', { ascending: false }),
      ),

    async get(companyId, id) {
      const found = await db
        .from('requests')
        .select('*')
        .eq('company_id', companyId)
        .eq('id', id)
        .maybeSingle()
      if (found.error !== null) {
        throw new RepositoryError(`Could not read request ${id}: ${found.error.message}`)
      }
      return found.data === null ? null : toRequest(found.data as Row)
    },

    async create(request, ctx) {
      /*
       * THE MARK, MOVED FIRST, and the row written against the number it gave.
       *
       * Optimistically: the update carries the value it expects to replace, so
       * two devices racing cannot both take REQ-0014 — the loser's update
       * matches no row and it asks again with what the winner left. Three
       * attempts, then it gives up rather than spinning: a screen waiting on a
       * loop that cannot end is worse than an error somebody can retry.
       *
       * The device does this inside one SQLite transaction; PostgREST has no
       * transaction to join, so the compare-and-set is what stands in for one.
       * The unique index on (company_id, number) is the floor under both.
       */
      for (let attempt = 0; attempt < 3; attempt++) {
        const [existing, mark] = await Promise.all([
          db.from('requests').select('number').eq('company_id', request.companyId),
          db
            .from('request_numbers')
            .select('minted')
            .eq('company_id', request.companyId)
            .maybeSingle(),
        ])
        if (existing.error !== null) {
          throw new RepositoryError(`Could not number the request: ${existing.error.message}`)
        }
        if (mark.error !== null) {
          throw new RepositoryError(`Could not number the request: ${mark.error.message}`)
        }

        const seen = mark.data === null ? null : Number((mark.data as Row)['minted'] ?? 0)
        const { number, minted } = mintRequestNumber({
          minted: seen ?? 0,
          existing: (existing.data ?? []).map((row) => ({
            number: String((row as Row)['number'] ?? ''),
          })),
        })

        const moved =
          seen === null
            ? await db
                .from('request_numbers')
                .insert({ company_id: request.companyId, minted })
                .select()
            : await db
                .from('request_numbers')
                .update({ minted })
                .eq('company_id', request.companyId)
                .eq('minted', seen)
                .select()
        // A lost race: somebody else moved the mark between the read and the
        // write. Read it again rather than writing a number they just took.
        if (moved.error !== null || (moved.data ?? []).length === 0) continue

        return toRequest(
          await insertOnce(db, 'requests', request.companyId, ctx, {
            ...fromRequest({ ...request, number }),
          }),
        )
      }
      throw new RepositoryError('Could not reserve a request number. Please try again.')
    },

    async update(id, patch, ctx) {
      // `number`, `id` and `companyId` are never patched — see the device's
      // copy of this rule in `src/data/sqlite/requests.ts`.
      const { id: _id, companyId: _companyId, number: _number, customerId, ...allowed } = patch
      const written = await db
        .from('requests')
        .update({
          ...fromRequest(allowed),
          // Null, not absent: an undefined key never leaves the phone, and a
          // contact let go of would come back on the next read.
          ...('customerId' in patch ? { customer_id: customerId ?? null } : {}),
          idempotency_key: ctx.idempotencyKey,
        })
        .eq('id', id)
        .select()
        .maybeSingle()
      return toRequest(orThrow(`Could not update request ${id}`, written) as Row)
    },

    async remove(id) {
      const found = await db.from('requests').select('pages').eq('id', id).maybeSingle()
      if (found.error !== null) {
        throw new RepositoryError(`Could not read request ${id}: ${found.error.message}`)
      }
      if (found.data === null) return
      const pages = (found.data as Row)['pages']
      const assetIds = Array.isArray(pages)
        ? [...new Set((pages as RequestPage[]).flatMap(assetsOf))]
        : []
      const removed = await db.from('requests').delete().eq('id', id)
      if (removed.error !== null) {
        throw new RepositoryError(`Could not delete request ${id}: ${removed.error.message}`)
      }
      // In the Bin its pictures wait with it (0045). Without one, they go too.
      const held = await db.from('bin').select('record_id').eq('record_id', id).limit(1)
      if (held.error !== null && assetIds.length > 0) {
        // Only this kind, spelled out in the statement rather than trusted to
        // the ids: a page id that somehow named a signature deletes nothing.
        const images = await db
          .from('assets')
          .delete()
          .eq('kind', 'request_page')
          .in('id', assetIds)
        if (images.error !== null) {
          throw new RepositoryError(`Could not discard the pages: ${images.error.message}`)
        }
      }
    },
  }
}
