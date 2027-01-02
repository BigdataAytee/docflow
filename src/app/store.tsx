/**
 * The one place screens get data (§C).
 *
 * Screens import repositories from `src/data/repositories` and nothing else —
 * never a DB client, never Supabase, never SQLite (CLAUDE.md). This provider is
 * the seam: it reads through the repository contracts and hands screens plain
 * arrays, so swapping the in-memory implementation for SQLite or Supabase
 * changes nothing above this file.
 *
 * Two rules it keeps:
 *
 *  · **Every mutation carries an idempotency key.** A retried write is a
 *    no-op (§M), and the key is how each implementation guarantees that.
 *  · **Nothing derived is stored.** Balances, paid/overdue, counts and totals
 *    are computed by the domain layer at read time (Rule #3). This holds
 *    records, not conclusions.
 */

import { FORMER } from '../domain/customers/former'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'

import { useCompany } from './context'
import { HasBin } from './hasBin'
import type {
  Company,
  Customer,
  CustomerPatch,
  DocumentRecord,
  Expense,
  MutationContext,
  Payment,
  RecurrenceRecord,
  Repositories,
  SavedItem,
  ShareEvent,
  CreditNoteRecord,
  AssetRecord,
  RequestPatch,
  RequestRecord,
  FollowingLine,
  BinEntry,
  BinKind,
} from '../data/repositories'
import { calledInBin, linkId, linksGone } from '../data/repositories/bin'
import { DOCUMENT_TYPES, type DocumentType } from '../domain/documents/types'
import { startsWith } from '../domain/documents/quotationNote'
import { madeFrom, onSamePaper, onUsual } from '../features/documents/onPaper'
import { type CaughtUp, runCatchUp } from '../features/recurring/run'
import { todayIso } from '../domain/dates/calendar'
import { useKeeping, useSending } from './nearby'
import { startRepeating } from '../features/recurring/schedule'
import { apart } from '../domain/requests/order'
import { inTime } from '../web/inTime'
import { type LinkKind, linkFor, mintToken } from '../features/links/token'
import type { FrozenLabels } from '../domain/documents/types'

export interface AppData {
  readonly company: Company | null
  readonly customers: readonly Customer[]
  readonly documents: readonly DocumentRecord[]
  readonly payments: readonly Payment[]
  readonly items: readonly SavedItem[]
  readonly expenses: readonly Expense[]
  readonly shares: readonly ShareEvent[]
  readonly creditNotes: readonly CreditNoteRecord[]
  /** Without the pictures of enquiries: `usePictures` fetches those one at a time. */
  readonly assets: readonly AssetRecord[]
  /** The enquiry inbox (the owner's decision of 22 Dec 2026). */
  readonly requests: readonly RequestRecord[]
  /** The purchase orders, which are kept with them (`src/domain/requests/order.ts`). */
  readonly orders: readonly RequestRecord[]
  /**
   * Monthly repeats (§L4), so a screen can show a toggle that is really on —
   * or `null` when this backend has no repeats at all.
   *
   * NULL AND EMPTY ARE DIFFERENT FACTS, and keeping them apart is the whole
   * point. `[]` means "nothing repeats yet", which is the ordinary state of a
   * new account. `null` means "this install cannot do repeats", which is what
   * a backend missing the table is saying. Collapsing the second into the
   * first would show a working toggle that silently does nothing — the exact
   * shape §N forbids and this codebase keeps having to dig out.
   *
   * Repeat is an optional Phase 2.5 feature. Its absence must cost the Repeat
   * panel and nothing else: it used to cost the whole app, because the read
   * sat on the critical load path and its failure became the app's error.
   */
  readonly recurrences: readonly RecurrenceRecord[] | null
  /**
   * Months the launch catch-up owed but did not create, because the gap was
   * longer than the bound. Never silently zero when months were dropped — §L4
   * asks for it out loud, and an owner should not discover eleven missing
   * invoices by counting.
   */
  readonly caughtUpSkipped: readonly string[]
  /** True until the first load settles. Screens show skeletons, never spinners. */
  readonly loading: boolean
  /**
   * What could not be read. Its list is empty because nobody knows, NOT
   * because there is nothing: whoever adds one up looks here first.
   */
  readonly missing: readonly Part[]
  /** Only when nothing at all could be read. */
  readonly error: string | null
  /** When what is shown was read, if it is the copy kept on this device. Null: it is what the account has. */
  readonly asOf: string | null
  /** The account was asked for newer and nobody answered. */
  readonly unreached: boolean
}

export interface AppActions {
  /** What is held this moment, for work that outlives the render it began in. */
  now(): AppData
  reload(): Promise<void>
  /**
   * A FUNCTION WHEN THE PATCH IS BUILT FROM WHAT IS ALREADY THERE.
   *
   * `{ bankFields: { ...company.bankFields, [kind]: value } }` spreads the
   * company this RENDER saw. Two bank boxes filled inside one save therefore
   * both started from the same old list, and the second write put the first
   * one's box back to empty: an invoice went out with a bank and a name and
   * no account number. The function is handed the stored company, after every
   * earlier save has finished.
   */
  updateCompany(patch: Partial<Company> | ((stored: Company) => Partial<Company>)): Promise<void>
  addCustomer(customer: Omit<Customer, 'id' | 'companyId'>): Promise<Customer>
  /** Many at once, read back once. What is in already stays in if one fails. */
  addCustomers(fresh: readonly Omit<Customer, 'id' | 'companyId'>[], added: (count: number) => void): Promise<void>
  updateCustomer(id: string, patch: CustomerPatch): Promise<void>
  /** Only somebody nothing was ever made for: refused otherwise. */
  removeCustomer(id: string, quiet?: boolean): Promise<void>
  /** Out of the customers and every list, or back in them. Their papers stay theirs (`former.ts`). */
  archiveCustomer(id: string, isArchived: boolean): Promise<void>
  /** `quiet`: the app tidying up after something else, so nobody is offered it back. */
  discardDraft(id: string, quiet?: boolean): Promise<void>
  removeItem(id: string): Promise<void>
  replaceExpense(expense: Expense): Promise<void>
  removeExpense(id: string): Promise<void>
  /**
   * `signatureAssetId` is §G's default signature: it "signs new documents
   * unless you draw a different one", so it is applied once at creation
   * rather than re-applied on every open — otherwise clearing it on one draft
   * would silently come back.
   */
  createDraft(
    type: DocumentType,
    currency: string,
    signatureAssetId?: string,
  ): Promise<DocumentRecord>
  /**
   * A draft created under a key the CALLER derives — a conversion's
   * `conv:<source>:<type>`, a receipt's `rct:<payment>`. §M requires retried
   * creates, conversions and recurrence jobs never to duplicate, and a derived
   * key makes that arithmetic rather than luck.
   */
  createDraftWithKey(
    draft: Omit<DocumentRecord, 'id' | 'companyId' | 'issuedReference' | 'frozenLabels'>,
    idempotencyKey: string,
  ): Promise<DocumentRecord>
  updateDraft(id: string, patch: Partial<DocumentRecord>): Promise<void>
  issue(
    id: string,
    issued: { reference: string; frozenLabels: FrozenLabels; totalMinor: number; stillToFollow?: readonly FollowingLine[] },
  ): Promise<void>
  /** Why one line of an order has not gone yet. */
  noteDelivery(id: string, lineId: string, note: string): Promise<void>
  /** An invoice no waybill will ever come of, or one that has goods after all. */
  setNothingToDeliver(id: string, nothing: boolean): Promise<void>
  /** Cancelled is for good, and asks why. Everything else about it stays as it was issued. */
  transition(id: string, to: string, reason?: string): Promise<void>
  /**
   * §P: "atomic delivered + timestamp". One repository write, so a delivery
   * can never be marked delivered with nobody's signature on it.
   */
  signDelivery(
    id: string,
    evidence: {
      signerName: string
      signerRole?: string
      signedAt: string
      signerSignatureAssetId: string
    },
  ): Promise<void>
  /**
   * `idempotencyKey` is optional and means "this submission": pass a key
   * derived from the gesture and a double tap records one payment, not two
   * (§M). Money is the one place where a retry must never add (Rule #3).
   */
  recordPayment(payment: Omit<Payment, 'id'>, idempotencyKey?: string): Promise<Payment>
  reversePayment(paymentId: string, reason: string): Promise<void>
  /** Taken before its bill was made, and put on it now: the same sum. */
  movePayment(was: Payment, payment: Omit<Payment, 'id'>, idempotencyKey: string, reason: string): Promise<Payment>
  /** Out of the Bin, as it was. */
  restore(entry: Pick<BinEntry, 'id' | 'kind'>): Promise<void>
  /** Nobody took the offer. */
  letGo(): void
  rememberItem(item: Omit<SavedItem, 'id' | 'companyId' | 'timesUsed'>): Promise<void>
  addExpense(expense: Omit<Expense, 'id' | 'companyId'>): Promise<void>
  /**
   * §L4's Repeat toggle, switched on from the document being looked at.
   *
   * The schedule is stored, not held on the screen — which is the whole point
   * of it existing: the toggle used to write to component state and nothing
   * else, so switching Repeat on and walking away switched it back off.
   */
  startRepeat(documentId: string, issueDate: string): Promise<void>
  /** Switching Repeat off. Past drafts stand; nothing new is produced. */
  stopRepeat(documentId: string, on: string): Promise<void>
  /** §M: a handoff is recorded; delivery never is. */
  recordShare(event: Omit<ShareEvent, 'id' | 'companyId'>): Promise<void>
  /**
   * Stores an image — a drawn signature, a delivery photo, a receipt photo.
   * Immutable once written, so an issued document's evidence cannot change
   * under it (§P); attaching another makes a NEW asset.
   */
  storeAsset(kind: AssetRecord['kind'], dataUrl: string): Promise<AssetRecord>
  /** §E's "delivery photo asset", captured on an issued delivery (§G, §P). */
  attachDeliveryPhoto(id: string, assetId: string): Promise<void>
  /**
   * §G's copy-link actions. Returns the URL ONCE — the token exists in one
   * place for one moment, and only its hash is kept (§P). Asking again mints
   * a new link and kills the old one, which is also how a link sent by
   * mistake is revoked.
   */
  mintPublicLink(documentId: string, kind: LinkKind, baseUrl: string): Promise<string>
  /**
   * THE ENQUIRY INBOX (the owner's decision of 22 Dec 2026).
   *
   * `addRequest` returns the record so the screen can go straight to it —
   * with the NUMBER the store minted, which the screen never guesses.
   */
  addRequest(request: Omit<RequestRecord, 'id' | 'companyId' | 'number'>): Promise<RequestRecord>
  /**
   * A FUNCTION is handed the request as it is stored, after every earlier
   * change to one: a page read in the background and a detail typed over it
   * meet here, and neither may put the other back. It answers null to leave
   * it alone, and is not called at all once the request is gone; then the
   * answer here is null too.
   */
  updateRequest(
    id: string,
    patch: RequestPatch | ((stored: RequestRecord) => RequestPatch | null),
  ): Promise<RequestRecord | null>
  /** Takes the page images with it; nothing is left pointing at nothing. */
  removeRequest(id: string, quiet?: boolean): Promise<void>
  /** Rule #5's middle correction. Append-only; the invoice is untouched. */
  issueCreditNote(
    note: Omit<CreditNoteRecord, 'id' | 'companyId'>,
    idempotencyKey: string,
  ): Promise<CreditNoteRecord>
}

/** What was deleted a moment ago, while it can be had back with one tap. */
export type Deleted = Pick<BinEntry, 'id' | 'kind' | 'name' | 'sort'>

export type AppStore = AppData & {
  readonly actions: AppActions
  /**
   * False only for somebody the account says is staff. It decides what is
   * shown; what is ALLOWED the database decides again (0045).
   */
  readonly isOwner: boolean
  readonly deleted: Deleted | null
  /** Something was not deleted after all. */
  readonly refused: boolean
}

const AppDataContext = createContext<AppStore | null>(null)

const EMPTY: AppData = {
  company: null,
  customers: [],
  documents: [],
  payments: [],
  items: [],
  expenses: [],
  shares: [],
  creditNotes: [],
  assets: [],
  recurrences: null,
  caughtUpSkipped: [],
  loading: true,
  missing: [],
  error: null,
  asOf: null,
  unreached: false,
  requests: [],
  orders: [],
}

/**
 * The launch catch-up, which must never be the reason the app will not open.
 *
 * §L4 wants the missed months created on next launch. Rule #6 is stronger:
 * documents are never hostage, and a schedule that cannot be read — a source
 * deleted mid-write, a half-applied migration — must not hold the records
 * somebody already has. So a failure here is swallowed into "nothing was
 * caught up" and the app loads; the schedule is still on the device and the
 * next launch tries again.
 *
 * Deliberately NOT swallowed anywhere else: a catch-up that half-wrote still
 * threw, and `runCatchUp` is safe to re-run precisely because it asks the
 * documents what it already did.
 */
async function catchUpSafely(
  repositories: Repositories,
  companyId: string,
): Promise<CaughtUp> {
  try {
    return await inTime(runCatchUp({ repositories, companyId }), PATIENCE_MS)
  } catch {
    return { created: [], skipped: [] }
  }
}

/** What is read separately, so that saving one thing re-reads one thing. */
export type Part = Exclude<keyof AppData, 'orders' | 'loading' | 'missing' | 'error' | 'caughtUpSkipped' | 'asOf' | 'unreached'>

export const PARTS: readonly Part[] = [
  'company', 'customers', 'documents', 'payments', 'items', 'expenses',
  'shares', 'creditNotes', 'assets', 'requests', 'recurrences',
]

const partsOf = (repositories: Repositories, companyId: string): { [P in Part]: () => Promise<AppData[P]> } => ({
  company: () => repositories.companies.get(companyId),
  customers: () => repositories.customers.list(companyId),
  documents: async () =>
    (await Promise.all(DOCUMENT_TYPES.map((type) => repositories.documents.listByType(companyId, type)))).flat(),
  payments: () => repositories.payments.listForCompany(companyId),
  items: () => repositories.items.list(companyId),
  expenses: () => repositories.expenses.list(companyId),
  shares: () => repositories.shares.list(companyId),
  creditNotes: () => repositories.credits.list(companyId),
  assets: () => repositories.assets.listDrawn(companyId),
  requests: () => repositories.requests.list(companyId),
  recurrences: () => repositories.recurrences.list(companyId),
})

const shownOf = (data: AppData): AppData => ({ ...data, ...apart(data.requests) })

/** What is read again when one comes back: itself, and what it was for. */
const BACK: Readonly<Record<BinKind, readonly Part[]>> = {
  documents: ['documents', 'customers', 'requests'],
  requests: ['requests', 'customers', 'documents'],
  customers: ['customers', 'requests'],
  items: ['items'],
  expenses: ['expenses'],
  payment_link: ['company'],
}

/** A table that never answers must not hold up the ones that did. */
const PATIENCE_MS = 20_000

export function AppDataProvider({ children }: { children: ReactNode }) {
  const { companyId, repositories } = useCompany()
  /** `requests` here is all of them, orders too: `shownOf` tells them apart. */
  const [data, setShown] = useState<AppData>(EMPTY)
  const latest = useRef<AppData>(EMPTY)
  const setData = useCallback((next: (current: AppData) => AppData): void => {
    latest.current = next(latest.current)
    setShown(latest.current)
  }, [])

  // Every read takes a number, so a slow one that finishes after a newer one
  // cannot overwrite it — the sort of bug that shows only on a bad connection.
  const asked = useRef(0)
  const shown = useRef<Partial<Record<Part, number>>>({})
  /** The last single row put in place, which a list read before it lacks. */
  const placed = useRef<Partial<Record<Part, number>>>({})

  const [isStaff, setStaff] = useState(false)
  const [deleted, setDeleted] = useState<Deleted | null>(null)
  const [refused, setRefused] = useState(false)
  /** Whether this account has a Bin yet: where it has none, nothing is offered back. */
  const hasBin = useRef(repositories.people === undefined)
  const [isBinned, setBinned] = useState(hasBin.current)

  /** The day the repeats were last caught up. */
  const caughtUpOn = useRef('')

  /** The last company save, so the next one starts from what it stored. */
  const companySaves = useRef<Promise<void>>(Promise.resolve())
  const requestSaves = useRef<Promise<unknown>>(Promise.resolve())

  /**
   * Reads the named parts and shows them together.
   *
   * EACH FAILURE IS ITS OWN. All of them used to stand or fall together, so a
   * database without the enquiries' table showed nobody their invoices. One
   * that fails is `missing`, and the rest are shown.
   *
   * What is already on the screen stays when looking again fails (a lost
   * connection), except money: after a payment is written, the figures from
   * before it would invite somebody to record it twice.
   */
  const read = useCallback(
    async (parts: readonly Part[], also: Partial<AppData> = {}): Promise<void> => {
      const mine = (asked.current += 1)
      const readers = partsOf(repositories, companyId)
      const looking = parts.length === PARTS.length
      const rows = await Promise.all(
        parts.map(async (part): Promise<readonly [Part, AppData[Part] | undefined]> => {
          try {
            return [part, await inTime<AppData[Part]>(readers[part](), PATIENCE_MS)]
          } catch (cause) {
            console.warn(`Could not read ${part}:`, cause)
            return [part, undefined]
          }
        }),
      )
      const late = parts.filter((part) => (placed.current[part] ?? 0) > mine)
      const news = rows.filter(([part]) => mine > (shown.current[part] ?? 0) && !late.includes(part))
      const fresh = news.filter(([, row]) => row !== undefined)
      const kept = (part: Part): boolean =>
        shown.current[part] !== undefined && (looking || (part !== 'payments' && part !== 'creditNotes'))
      // Nobody answered at all: the copy kept here stays, and says how old it is.
      if (latest.current.asOf !== null && rows.every(([, row]) => row === undefined)) {
        setData((current) => ({ ...current, unreached: true }))
        return
      }
      const lost = news.flatMap(([part, row]) => (row === undefined && !kept(part) ? [part] : []))
      for (const [part] of fresh) shown.current[part] = mine
      if (news.length > 0) {
        setData((current) => {
          const missing = [...current.missing.filter((part) => !fresh.some(([read]) => read === part)), ...lost.filter((part) => !current.missing.includes(part))]
          return {
            ...current,
            ...also,
            ...Object.fromEntries(fresh),
            // Null is this feature's own word for "there are no repeats here".
            ...(missing.includes('recurrences') ? { recurrences: null } : {}),
            loading: false,
            // One thing saved and read back says nothing about the rest.
            ...(looking ? { asOf: null, unreached: false } : {}),
            missing,
            error: PARTS.every((part) => missing.includes(part)) ? 'nothing could be read' : null,
          }
        })
      }
      if (late.length > 0) await read(late)
    },
    [companyId, repositories, setData],
  )

  const load = useCallback(async () => {
    // The catch-up runs BEFORE the read, not after: §L4's drafts are part of
    // what the app has, so the first render should already show them rather
    // than the list growing a moment later. Its failure stops nothing.
    //
    // Not over a network: there it is several trips there and back before
    // anything is shown, so it follows, and only where something repeats.
    const today = todayIso()
    if (repositories.waiting !== undefined) {
      await read(PARTS)
      const { recurrences, asOf, missing } = latest.current
      if (asOf !== null || missing.includes('documents') || (recurrences ?? []).length === 0) return
      const { created, skipped } = await catchUpSafely(repositories, companyId)
      caughtUpOn.current = today
      setData((current) => ({ ...current, caughtUpSkipped: skipped }))
      if (created.length > 0) await read(['documents'])
      return
    }
    const caughtUp = await catchUpSafely(repositories, companyId)
    caughtUpOn.current = today
    await read(PARTS, { caughtUpSkipped: caughtUp.skipped })
  }, [companyId, repositories, read, setData])

  useSending(repositories, companyId, read)
  useKeeping(repositories, companyId, data, PARTS)

  useEffect(() => {
    void load()
    // What was read last time, on the screen while this time's is on its way.
    void repositories.kept?.last(companyId).then((held) => {
      if (held === null || !latest.current.loading || held.parts['company'] === undefined) return
      const missing = PARTS.filter((part) => !(part in held.parts))
      setData((current) => ({ ...current, ...Object.fromEntries(Object.entries(held.parts).filter(([part]) => (PARTS as readonly string[]).includes(part))), missing, asOf: held.at, loading: false }))
    })
  }, [load, repositories, companyId, setData])

  /**
   * RE-READ WHEN THE APP COMES BACK TO THE FRONT (§M, §P).
   *
   * A customer signing a delivery does it on THEIR phone, through the public
   * link — the owner's app is not part of that conversation. The edge
   * function writes the signature and kills the token atomically, so the
   * record is correct the moment they lift their finger; the owner's copy
   * simply had no reason to look again. Nothing in the app re-read unless the
   * owner themselves changed something, so a signed delivery stayed unsigned
   * on the owner's screen until they happened to navigate somewhere that
   * rebuilt the store.
   *
   * `visibilitychange` and `focus` both mean somebody is looking at this again,
   * which is the moment to find out whether the world moved while they were not.
   *
   * It is a re-read, not a sync: `load` is the same function the first render
   * uses, so an offline device fails it exactly the way it already fails and
   * keeps showing what it has (Rule #2).
   *
   * Records kept in this browser are written by this page and nobody else, so
   * there it reads nothing — until the day has turned, when a repeat may owe
   * a draft. It used to read everything back at every switch of app.
   */
  useEffect(() => {
    const again = () => {
      if (globalThis.document?.visibilityState === 'hidden') return
      if (repositories.publicPages || caughtUpOn.current !== todayIso()) void load()
    }

    globalThis.addEventListener?.('visibilitychange', again)
    globalThis.addEventListener?.('focus', again)
    globalThis.addEventListener?.('online', again)

    return () => {
      globalThis.removeEventListener?.('visibilitychange', again)
      globalThis.removeEventListener?.('focus', again)
      globalThis.removeEventListener?.('online', again)
    }
  }, [load, repositories])

  // Once the account has answered, and behind everything that is looked at.
  const isCurrent = !data.loading && data.asOf === null && data.error === null
  useEffect(() => {
    if (!isCurrent) return
    const quietly = (cause: unknown): void => console.warn('Not known yet:', cause)
    // Looking is also what clears out what has been there 30 days.
    void repositories.bin.list(companyId).then(() => {
      hasBin.current = true
      setBinned(true)
    }, quietly)
    void repositories.people?.list(companyId).then((people) => setStaff(people.some(({ isMe, role }) => isMe && role === 'staff')), quietly)
  }, [isCurrent, repositories, companyId])

  const actions = useMemo<AppActions>(() => {
    const offerBack = (kind: BinKind, id: string, row: object | undefined, quiet = false): void => {
      if (quiet || !hasBin.current || row === undefined) return
      const called = calledInBin(kind, row as Readonly<Record<string, unknown>>, (customer) => latest.current.customers.find((each) => each.id === customer)?.name)
      if (called !== null) setDeleted({ id, kind, ...called })
    }
    const held = (part: 'customers' | 'documents' | 'items' | 'expenses' | 'requests', id: string): object | undefined => (latest.current[part] as readonly { readonly id: string }[]).find((each) => each.id === id)
    /**
     * One key per logical operation. Callers that need a retry to collapse
     * onto the same write pass their own key through the patch's own identity
     * — here each user gesture is its own operation.
     */
    const key = (what: string): MutationContext => ({
      idempotencyKey: `${what}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`,
    })

    /** One new or changed row, on the screen now. The rest of its list has not moved. */
    const put = <P extends 'customers' | 'documents' | 'payments' | 'items' | 'expenses' | 'shares' | 'creditNotes' | 'assets' | 'requests'>(part: P, id: string, row: AppData[P][number] | null): void => {
      placed.current[part] = asked.current += 1
      setData((current) => {
        const list = current[part] as readonly { readonly id: string }[]
        return {
          ...current,
          [part]: row === null ? list.filter((held) => held.id !== id) : list.some((held) => held.id === id) ? list.map((held) => (held.id === id ? row : held)) : [row, ...list],
        }
      })
    }
    const isNear = repositories.waiting !== undefined
    const newRow = (what: string): MutationContext => ({ ...key(what), ...(isNear ? { id: crypto.randomUUID() } : {}) })
    /**
     * After a write: here everything is read back, which costs nothing. Over a
     * network the row the write answered with is put in its place, and only
     * what the server may have changed beside it is read, behind.
     */
    const wrote = async <P extends Parameters<typeof put>[0]>(part: P, id: string, row: AppData[P][number] | null, ...beside: Part[]): Promise<void> => {
      if (!isNear) return read([part, ...beside])
      put(part, id, row as never)
      if (beside.length > 0) void read(beside)
    }

    /** One request changed is one request replaced, not three hundred re-read. */
    const place = (id: string, record: RequestRecord | null): void => put('requests', id, record)
    /** A document that came back from a write. */
    const wroteDocument = (row: DocumentRecord): Promise<void> => wrote('documents', row.id, row)

    return {
      now: () => shownOf(latest.current),
      reload: load,
      async updateCompany(patch) {
        const write = async (): Promise<void> => {
          const change = async (): Promise<Partial<Company>> => {
            if (typeof patch !== 'function') return patch
            // Held here with every save made to it, unless it is yesterday's copy.
            const { company, asOf } = latest.current
            const stored = isNear && asOf === null && company !== null ? company : await repositories.companies.get(companyId)
            if (stored === null) throw new Error(`No company ${companyId}.`)
            return patch(stored)
          }
          const before = latest.current.company?.paymentLinks
          const company = await repositories.companies.update(companyId, await change(), key('company'))
          const [gone] = linksGone(before, company.paymentLinks)
          if (gone !== undefined) offerBack('payment_link', linkId(gone.provider), gone)
          if (!isNear) return
          placed.current.company = asked.current += 1
          setData((current) => ({ ...current, company }))
        }
        // One at a time, and a failed save must not stop the next.
        const mine = companySaves.current.then(write, write)
        companySaves.current = mine
        await mine
        if (!isNear) await read(['company'])
      },
      async addCustomer(customer) {
        const created = await repositories.customers.create({ ...customer, companyId }, newRow('customer.create'))
        await wrote('customers', created.id, created)
        return created
      },
      async addCustomers(fresh, added) {
        const waiting = [...fresh]
        let [done, stopped] = [0, false]
        const work = async (): Promise<void> => {
          for (let next = waiting.shift(); next !== undefined && !stopped; next = waiting.shift()) {
            try {
              await repositories.customers.create({ ...next, companyId }, key('customer.create'))
            } catch (cause) {
              stopped = true
              throw cause
            }
            added((done += 1))
          }
        }
        // A few at a time: over a network, one by one is minutes for a long list.
        const all = await Promise.allSettled([work(), work(), work(), work()])
        await read(['customers'])
        const failed = all.find((one) => one.status === 'rejected')
        if (failed !== undefined) throw failed.reason
      },
      async updateCustomer(id, patch) {
        await wrote('customers', id, await repositories.customers.update(id, patch, key('customer.update')))
      },
      async archiveCustomer(id, isArchived) {
        const labels = (latest.current.customers.find((each) => each.id === id)?.labels ?? []).filter((label) => label !== FORMER)
        await this.updateCustomer(id, { labels: isArchived ? [...labels, FORMER] : labels })
      },
      async removeCustomer(id, quiet) {
        const row = held('customers', id)
        await repositories.customers.remove(companyId, id, key('customer.remove'))
        await wrote('customers', id, null, 'requests')
        offerBack('customers', id, row, quiet)
      },
      async discardDraft(id, quiet) {
        const row = held('documents', id)
        await repositories.documents.discardDraft(id, key('document.discard'))
        await wrote('documents', id, null, 'requests')
        offerBack('documents', id, row, quiet)
      },
      async restore({ id, kind }) {
        await repositories.bin.restore(companyId, id, key('bin.restore'))
        setDeleted((offered) => (offered?.id === id ? null : offered))
        await read(BACK[kind])
      },
      letGo: () => {
        setDeleted(null)
        setRefused(false)
      },
      async removeItem(id) {
        const row = held('items', id)
        await repositories.items.remove(id, key('item.remove'))
        await wrote('items', id, null)
        offerBack('items', id, row)
      },
      async replaceExpense(expense) {
        await wrote('expenses', expense.id, await repositories.expenses.replace(expense, key('expense.replace')))
      },
      async removeExpense(id) {
        const row = held('expenses', id)
        await repositories.expenses.remove(id, key('expense.remove'))
        await wrote('expenses', id, null)
        offerBack('expenses', id, row)
      },
      async createDraft(type, currency, signatureAssetId) {
        const created = await repositories.documents.createDraft(
            {
              companyId,
              type,
              status: 'draft',
              currency,
              lineItems: [],
              totalMinor: 0,
              /*
               * The record's own date, set at creation and not by anybody.
               *
               * A money document lets the owner change it on step 1; a
               * DELIVERY does not show it at all — its two dates are Dispatch
               * and Expected (§E, and the reference's own `dfield` branch).
               * But it still has to EXIST: a customer's history sorts on it,
               * and a delivery without one sinks to the bottom of that list
               * regardless of when it actually happened.
               *
               * `todayIso`, never a sliced instant: a calendar day is the
               * company's own, and slicing dates a document in UTC (§V).
               */
              issueDate: todayIso(),
              ...onUsual(latest.current.company),
              ...startsWith(latest.current.company, type),
              ...(signatureAssetId === undefined ? {} : { signatureAssetId }),
            },
            newRow('document.create'),
          )
        await wroteDocument(created)
        return created
      },
      async createDraftWithKey(draft, idempotencyKey) {
        const created = await repositories.documents.createDraft(
            { ...onUsual(latest.current.company), ...onSamePaper(latest.current.documents.find(({ id }) => id === madeFrom(draft)), draft, latest.current.company), companyId },
            // The key is the operation's own identity (§M), not a fresh one:
            // the same conversion, or the same payment's receipt, is one
            // document however many times it is asked for.
            { idempotencyKey },
          )
        await wroteDocument(created)
        return created
      },
      async updateDraft(id, patch) {
        await wroteDocument(await repositories.documents.updateDraft(id, patch, key('document.update')))
      },
      async issue(id, issued) {
        await wroteDocument(await repositories.documents.issue(id, issued, key('document.issue')))
      },
      async noteDelivery(id, lineId, note) {
        await wroteDocument(await repositories.documents.noteDelivery(id, lineId, note, key('document.note')))
      },
      async setNothingToDeliver(id, nothing) {
        await wroteDocument(await repositories.documents.setNothingToDeliver(id, nothing, key('document.nothing')))
      },
      async transition(id, to, reason) {
        await wroteDocument(await repositories.documents.transition(id, to, { ...key('document.transition'), ...(reason === undefined ? {} : { reason }) }))
      },
      async signDelivery(id, evidence) {
        await wroteDocument(await repositories.documents.signDelivery(id, evidence, key('document.sign')))
      },
      async recordPayment(payment, idempotencyKey) {
        const paid = await repositories.payments.record(
            payment,
            idempotencyKey === undefined
              ? key('payment.record')
              : { idempotencyKey },
          )
        await wrote('payments', paid.id, paid)
        return paid
      },
      async reversePayment(paymentId, reason) {
        await repositories.payments.reverse(paymentId, { ...key('payment.reverse'), reason })
        await read(['payments'])
      },
      async movePayment(was, payment, idempotencyKey, reason) {
        const { payments } = repositories
        if (payments.move !== undefined) {
          try {
            const moved = await payments.move(was.id, payment.allocations, { idempotencyKey, reason })
            await read(['payments'])
            return moved
          } catch (cause) {
            // An account that has not got it yet does it in the two steps it is.
            if (!(cause instanceof Error) || !/could not find the function/i.test(cause.message)) throw cause
          }
        }
        await this.reversePayment(was.id, reason)
        return this.recordPayment(payment, idempotencyKey)
      },
      async rememberItem(item) {
        // Only a help for next time: the line it came from is on the document.
        const remember = async (): Promise<void> => {
          try {
            const held = await repositories.items.remember({ ...item, companyId }, key('item.remember'))
            await wrote('items', held.id, held)
          } catch (cause) {
            console.warn('The item was not remembered:', cause)
          }
        }
        // So nobody stands waiting for it over a network.
        if (isNear) void remember()
        else await remember()
      },
      async addExpense(expense) {
        const created = await repositories.expenses.create({ ...expense, companyId }, newRow('expense.create'))
        await wrote('expenses', created.id, created)
      },
      async startRepeat(documentId, issueDate) {
        // The domain decides what a schedule IS — the day of month, the start
        // day, and `localDay` on the way in so an instant cannot date it in
        // UTC. This only stores what it returns.
        const schedule = startRepeating(documentId, issueDate)
        await repositories.recurrences.start(
          { ...schedule, companyId },
          key(`recurrence.start:${documentId}`),
        )
        // It may already owe a month, which `load` writes.
        await load()
      },
      async stopRepeat(documentId, on) {
        await repositories.recurrences.stop(
          companyId,
          documentId,
          on,
          key(`recurrence.stop:${documentId}`),
        )
        await read(['recurrences'])
      },
      async recordShare(event) {
        // The document has gone out already. A note of it that fails undoes nothing.
        try {
          const noted = await repositories.shares.record({ ...event, companyId }, newRow('share.record'))
          await wrote('shares', noted.id, noted)
        } catch (cause) {
          console.warn('The share was not noted:', cause)
        }
      },
      async storeAsset(kind, dataUrl) {
        const stored = await repositories.assets.store(
          { companyId, kind, dataUrl, createdAt: new Date().toISOString() },
          key('asset.store'),
        )
        // A page of an enquiry is never held here, so there is nothing to show.
        if (kind !== 'request_page') await wrote('assets', stored.id, stored)
        return stored
      },
      async mintPublicLink(documentId, kind, baseUrl) {
        const minted = await mintToken()
        // The URL is built BEFORE anything is stored. Minting replaces the
        // document's live token, so a failure after the write would have
        // killed a link the owner had already sent — and handed them an
        // error instead of a replacement.
        const url = linkFor(baseUrl, kind, minted.token)
        await repositories.linkTokens.mint(
          {
            documentId,
            companyId,
            tokenHash: minted.tokenHash,
            expiresAt: minted.expiresAt,
          },
          key('link.mint'),
        )
        // The only moment the secret is in one place: it goes into the URL
        // and is never written down (§P).
        return url
      },
      async attachDeliveryPhoto(id, assetId) {
        await wroteDocument(await repositories.documents.attachDeliveryPhoto(id, assetId, key('document.photo')))
      },
      async issueCreditNote(note, idempotencyKey) {
        const issued = await repositories.credits.issue({ ...note, companyId }, { idempotencyKey })
        await wrote('creditNotes', issued.id, issued)
        return issued
      },
      async addRequest(request) {
        // The NUMBER comes back from the store, which minted it inside the
        // transaction — the screen neither guesses it nor asks for it.
        const created = await repositories.requests.create({ ...request, companyId }, key('request'))
        place(created.id, created)
        return created
      },
      async updateRequest(id, patch) {
        const write = async (): Promise<RequestRecord | null> => {
          let change: RequestPatch | null
          if (typeof patch === 'function') {
            const stored = await repositories.requests.get(companyId, id)
            change = stored === null ? null : patch(stored)
          } else change = patch
          if (change === null) return null
          const updated = await repositories.requests.update(id, change, key('request.update'))
          place(id, updated)
          return updated
        }
        const mine = requestSaves.current.then(write, write)
        requestSaves.current = mine
        return mine
      },
      async removeRequest(id, quiet) {
        const row = held('requests', id)
        // In the same line, or a page read meanwhile could be written to it after.
        const write = async (): Promise<void> => {
          await repositories.requests.remove(id, key('request.remove'))
          place(id, null)
        }
        const mine = requestSaves.current.then(write, write)
        requestSaves.current = mine
        setRefused(false)
        try {
          await mine
        } catch (cause) {
          setRefused(quiet !== true)
          throw cause
        }
        offerBack('requests', id, row, quiet)
      },
    }
  }, [companyId, repositories, load, read, setData])

  const value = useMemo<AppStore>(() => ({ ...shownOf(data), actions, isOwner: !isStaff, deleted, refused }), [data, actions, isStaff, deleted, refused])

  return (
    <AppDataContext.Provider value={value}>
      <HasBin.Provider value={isBinned}>{children}</HasBin.Provider>
    </AppDataContext.Provider>
  )
}

export function useAppData(): AppStore {
  const value = useContext(AppDataContext)
  if (value === null) throw new Error('useAppData must be used inside an AppDataProvider.')
  return value
}

/** The documents of one type, which is how every list page asks (§G). */
export function documentsOfType(
  documents: readonly DocumentRecord[],
  type: DocumentType,
): DocumentRecord[] {
  return documents.filter((document) => document.type === type)
}

/** Counts for Home's four tiles, per internal type. */
export function countsByType(
  documents: readonly DocumentRecord[],
): Record<DocumentType, number> {
  const counts = { invoice: 0, quotation: 0, receipt: 0, waybill: 0 }
  for (const document of documents) counts[document.type] += 1
  return counts
}
