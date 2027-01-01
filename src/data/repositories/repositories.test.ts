/**
 * The repository contracts — run against EVERY implementation (§C, §Q Phase 4).
 *
 * These assert what a repository MEANS: mutations are idempotent, issued
 * documents refuse edits, reads are company-scoped, search matches the frozen
 * label, delivery evidence is one write and is captured once. A caller must
 * never discover one of those rules only when it reaches a real database.
 *
 * Which is why the suite no longer runs against the in-memory store alone. It
 * runs, case for case, against both that and SQLite — the implementation the
 * phone actually uses, on the real engine, via `node:sqlite`. Before Phase 4
 * the file said "every implementation must pass the same suite" and only one
 * implementation existed to say it about.
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { type Repositories, RepositoryError } from './index'
import type { CountableTable, RepositoryHarness } from './harness'
import { memoryHarness } from './memory/harness'
import { sqliteHarness, wasmHarness } from '../sqlite/harness'
import { freezeLabels } from '../../domain/locale/profile'
import { money } from '../../domain/money/money'
import { quantity } from '../../domain/documents/types'

const ACME = 'co_acme'
const RIVAL = 'co_rival'

const ctx = (key: string) => ({ idempotencyKey: key })

const draft = (companyId = ACME) => ({
  companyId,
  type: 'invoice' as const,
  status: 'draft',
  currency: 'NGN',
  lineItems: [
    { id: 'l1', description: 'Cement', quantityMilli: quantity(3), unitPriceMinor: 500_000, taxable: true },
  ],
  totalMinor: 1_500_000,
})

for (const harness of [memoryHarness, sqliteHarness, wasmHarness]) {
  describe(harness.name, () => {
    contract(harness)
  })
}

/**
 * Declared, not inlined, so the two runs above read as one sentence. Hoisting
 * makes the order legal; the suite is the same object either way.
 */
function contract(harness: RepositoryHarness): void {
let repos: Repositories
let count: (table: CountableTable) => Promise<number>
let linkTokenFields: () => Promise<string[]>
let dispose: () => Promise<void>

beforeEach(async () => {
  const store = await harness.create([ACME, RIVAL])
  repos = store.repositories
  count = store.count
  linkTokenFields = store.linkTokenFields
  dispose = store.dispose
})

afterEach(async () => {
  await dispose()
})

describe('What one document says under its totals', () => {
  it('is kept on the draft, and can be cleared', async () => {
    const { id } = await repos.documents.createDraft({ ...draft(), terms: 'Delivery: 3 weeks' }, ctx('t1'))
    expect((await repos.documents.get(ACME, id))?.terms).toBe('Delivery: 3 weeks')
    await repos.documents.updateDraft(id, { terms: undefined }, ctx('t2'))
    expect((await repos.documents.get(ACME, id))?.terms).toBeUndefined()
  })
})

describe('Every mutation is idempotent (§M)', () => {
  it('returns the same record when a create is replayed', async () => {
    const first = await repos.customers.create(
      { companyId: ACME, kind: 'person', name: 'Okoro', labels: [] },
      ctx('k1'),
    )
    const replayed = await repos.customers.create(
      { companyId: ACME, kind: 'person', name: 'Okoro', labels: [] },
      ctx('k1'),
    )

    // The same RECORD, not necessarily the same object: a store that reads the
    // row back satisfies §M exactly as well as one that returns its own array
    // entry. That one row exists is asserted on the next line.
    expect(replayed).toEqual(first)
    expect(await repos.customers.list(ACME)).toHaveLength(1)
  })

  it('does not merge two genuinely different mutations', async () => {
    await repos.customers.create({ companyId: ACME, kind: 'person', name: 'A', labels: [] }, ctx('k1'))
    await repos.customers.create({ companyId: ACME, kind: 'person', name: 'B', labels: [] }, ctx('k2'))
    expect(await repos.customers.list(ACME)).toHaveLength(2)
  })

  it('records a payment once however often it is replayed', async () => {
    const payment = {
      customerId: 'cus_1',
      amount: money('NGN', 50_000_00),
      paidAt: '2026-09-11T10:00:00Z',
      method: 'bank_transfer',
      source: 'manual' as const,
      allocations: [],
    }
    for (const _ of [1, 2, 3]) await repos.payments.record(payment, ctx('pay-key'))
    expect(await count('payments')).toBe(1)
  })

  it('stamps the allocations with the id it minted, not the caller handle', async () => {
    // A caller builds allocations against a local handle, because the real id
    // does not exist until this write. An allocation left naming that handle
    // points at a payment that is not there — invisible in memory, a broken
    // foreign key the moment this is SQLite (§E).
    const recorded = await repos.payments.record(
      {
        customerId: 'cus_1',
        amount: money('NGN', 50_000_00),
        paidAt: '2026-09-11T10:00:00Z',
        method: 'bank_transfer',
        source: 'manual' as const,
        allocations: [
          {
            id: 'local:doc_inv',
            paymentId: 'local',
            invoiceId: 'doc_inv',
            amount: money('NGN', 50_000_00),
          },
        ],
      },
      ctx('pay-stamp'),
    )

    expect(recorded.id).not.toBe('local')
    expect(recorded.allocations[0]?.paymentId).toBe(recorded.id)
    expect(recorded.allocations[0]?.id).toBe(`${recorded.id}:doc_inv`)
    // And the money is untouched by the re-stamping.
    expect(recorded.allocations[0]?.amount).toEqual(money('NGN', 50_000_00))
    expect(recorded.allocations[0]?.invoiceId).toBe('doc_inv')
  })
})

describe('Issued documents are immutable (Rule #5, §C)', () => {
  it('refuses to edit a document once issued', async () => {
    const created = await repos.documents.createDraft(draft(), ctx('d1'))
    const issued = await repos.documents.issue(
      created.id,
      {
        reference: 'INV-0001',
        frozenLabels: freezeLabels({ locale: 'EN-NG' }, 'invoice'),
        totalMinor: 1_500_000,
      },
      ctx('d1-issue'),
    )

    expect(issued.issuedReference).toBe('INV-0001')
    await expect(
      repos.documents.updateDraft(created.id, { totalMinor: 9 }, ctx('d1-edit')),
    ).rejects.toThrow(RepositoryError)
  })

  it('lets a draft be edited freely before issue', async () => {
    const created = await repos.documents.createDraft(draft(), ctx('d2'))
    const updated = await repos.documents.updateDraft(
      created.id,
      { totalMinor: 2_000_000 },
      ctx('d2-edit'),
    )
    expect(updated.totalMinor).toBe(2_000_000)
    expect(updated.issuedReference).toBeNull()
  })

  it('never lets an edit overwrite the frozen reference or labels', async () => {
    const created = await repos.documents.createDraft(draft(), ctx('d3'))
    const updated = await repos.documents.updateDraft(
      created.id,
      { issuedReference: 'FORGED', frozenLabels: null },
      ctx('d3-edit'),
    )
    expect(updated.issuedReference).toBeNull()
  })

  it('refuses a transition the lifecycle does not allow', async () => {
    const created = await repos.documents.createDraft(draft(), ctx('d4'))
    await repos.documents.issue(
      created.id,
      {
        reference: 'INV-0002',
        frozenLabels: freezeLabels({ locale: 'EN-NG' }, 'invoice'),
        totalMinor: 1_500_000,
      },
      ctx('d4-issue'),
    )
    await expect(repos.documents.transition(created.id, 'draft', ctx('d4-back'))).rejects.toThrow()
  })
})

describe('A repeat is a schedule, not a screen (§L4)', () => {
  const schedule = (over: Partial<Parameters<typeof repos.recurrences.start>[0]> = {}) => ({
    companyId: ACME,
    sourceDocumentId: 'doc_inv',
    dayOfMonth: 10,
    startedOn: '2026-01-10',
    ...over,
  })

  it('stores a schedule and reads it back', async () => {
    await repos.recurrences.start(schedule(), ctx('r1'))
    expect(await repos.recurrences.list(ACME)).toEqual([schedule()])
  })

  /**
   * One schedule per document. Switching Repeat on for a document that
   * already repeats is the SAME schedule — two rows would mean two catch-ups
   * for one invoice, which is a duplicate with extra steps.
   */
  it('replaces rather than adds when Repeat is switched on twice', async () => {
    await repos.recurrences.start(schedule(), ctx('r2a'))
    await repos.recurrences.start(schedule({ dayOfMonth: 25 }), ctx('r2b'))

    const stored = await repos.recurrences.list(ACME)
    expect(stored).toHaveLength(1)
    expect(stored[0]?.dayOfMonth).toBe(25)
  })

  it('ends a schedule rather than deleting it, so the drafts keep their reason', async () => {
    await repos.recurrences.start(schedule(), ctx('r3'))
    const stopped = await repos.recurrences.stop(ACME, 'doc_inv', '2026-04-01', ctx('r3-stop'))

    expect(stopped.endedOn).toBe('2026-04-01')
    expect(await repos.recurrences.list(ACME)).toHaveLength(1)
  })

  /**
   * A stopped schedule that is switched back on must lose its end date, or
   * `catchUp` reads it as still ended and silently produces nothing — a
   * toggle that says ON while doing nothing, which is the bug this whole
   * feature exists to fix.
   */
  it('clears the end date when a stopped repeat is started again', async () => {
    await repos.recurrences.start(schedule(), ctx('r4'))
    await repos.recurrences.stop(ACME, 'doc_inv', '2026-04-01', ctx('r4-stop'))
    await repos.recurrences.start(schedule({ startedOn: '2026-05-10' }), ctx('r4-again'))

    expect((await repos.recurrences.list(ACME))[0]?.endedOn).toBeUndefined()
  })

  it('refuses to stop a repeat that another company owns', async () => {
    await repos.recurrences.start(schedule(), ctx('r5'))
    await expect(
      repos.recurrences.stop(RIVAL, 'doc_inv', '2026-04-01', ctx('r5-stop')),
    ).rejects.toThrow(RepositoryError)
  })

  it('never lists the schedules of another company', async () => {
    await repos.recurrences.start(schedule(), ctx('r6'))
    expect(await repos.recurrences.list(RIVAL)).toEqual([])
  })
})

describe('A document remembers how it looks (§H, Rule #3)', () => {
  /**
   * The four design choices used to live in the builder's component state,
   * so closing the screen threw them away. The discount was the serious one:
   * it is applied at issue and baked into `totalMinor`, so the stored total
   * was right while the breakdown behind it could not be reproduced — a page
   * recomposed from the record printed a subtotal that disagreed with its own
   * payable. Rule #3 says money is never inferred; that was inference.
   */
  it('stores the design, the colour and the discount rate', async () => {
    const created = await repos.documents.createDraft(draft(), ctx('g1'))
    await repos.documents.updateDraft(
      created.id,
      {
        templateId: 'aurora',
        showLogo: false,
        brandColour: '#0F6E56',
        discountRatePpm: 75_000,
      },
      ctx('g1-design'),
    )

    const reloaded = await repos.documents.get(ACME, created.id)
    expect(reloaded?.templateId).toBe('aurora')
    expect(reloaded?.brandColour).toBe('#0F6E56')
    expect(reloaded?.discountRatePpm).toBe(75_000)
  })

  /**
   * SQLite has no boolean, and `?? null` on the way in would turn a logo that
   * was deliberately switched OFF into "never chosen" — which reads back as
   * the default, which is ON. The one value in this set that can be lost by
   * being falsy, so it gets its own case.
   */
  it('keeps a logo that was switched off switched off', async () => {
    const created = await repos.documents.createDraft(draft(), ctx('g2'))
    await repos.documents.updateDraft(created.id, { showLogo: false }, ctx('g2-off'))
    expect((await repos.documents.get(ACME, created.id))?.showLogo).toBe(false)
  })

  /** Freezes with everything else: the only way in refuses an issued document. */
  it('will not restyle a document after it is issued', async () => {
    const created = await repos.documents.createDraft(draft(), ctx('g3'))
    await repos.documents.issue(
      created.id,
      {
        reference: 'INV-0003',
        frozenLabels: freezeLabels({ locale: 'EN-NG' }, 'invoice'),
        totalMinor: 1_500_000,
      },
      ctx('g3-issue'),
    )
    await expect(
      repos.documents.updateDraft(created.id, { templateId: 'bold' }, ctx('g3-restyle')),
    ).rejects.toThrow(RepositoryError)
  })
})

describe('Delivery evidence is one write, and captured once (§P)', () => {
  const dispatched = async () => {
    const created = await repos.documents.createDraft(
      { ...draft(), type: 'waybill', totalMinor: 0, lineItems: [] },
      ctx('w1'),
    )
    await repos.documents.issue(
      created.id,
      { reference: 'WB-0001', frozenLabels: freezeLabels({ locale: 'EN-NG' }, 'waybill'), totalMinor: 0 },
      ctx('w2'),
    )
    await repos.documents.transition(created.id, 'dispatched', ctx('w3'))
    return created.id
  }

  const evidence = {
    signerName: 'Bisi Adeyemi',
    signerRole: 'Storekeeper',
    signedAt: '2026-09-12T14:30:00Z',
    signerSignatureAssetId: 'ast_1',
  }

  it('applies the mark, the signer, the moment and the status together', async () => {
    const id = await dispatched()
    const signed = await repos.documents.signDelivery(id, evidence, ctx('sign-1'))

    expect(signed.status).toBe('delivered')
    expect(signed.signerName).toBe('Bisi Adeyemi')
    expect(signed.signerRole).toBe('Storekeeper')
    expect(signed.signedAt).toBe('2026-09-12T14:30:00Z')
    expect(signed.signerSignatureAssetId).toBe('ast_1')
  })

  it('refuses to re-sign a delivery already signed for', async () => {
    const id = await dispatched()
    await repos.documents.signDelivery(id, evidence, ctx('sign-1'))

    // A later link use, a second device, a retried tap under a fresh key:
    // the evidence is sealed and none of them may alter it (§P).
    await expect(
      repos.documents.signDelivery(
        id,
        { ...evidence, signerName: 'Somebody Else', signerSignatureAssetId: 'ast_2' },
        ctx('sign-2'),
      ),
    ).rejects.toThrow(RepositoryError)

    const after = await repos.documents.get(ACME, id)
    expect(after?.signerName).toBe('Bisi Adeyemi')
    expect(after?.signerSignatureAssetId).toBe('ast_1')
  })

  it('refuses a delivery that never went out', async () => {
    const created = await repos.documents.createDraft(
      { ...draft(), type: 'waybill', totalMinor: 0, lineItems: [] },
      ctx('w1'),
    )
    await expect(
      repos.documents.signDelivery(created.id, evidence, ctx('sign-1')),
    ).rejects.toThrow()
  })

  it('writes once however often the same tap is replayed (§M)', async () => {
    const id = await dispatched()
    for (const _ of [1, 2, 3]) await repos.documents.signDelivery(id, evidence, ctx('sign-1'))
    const after = await repos.documents.get(ACME, id)
    expect(after?.signedAt).toBe('2026-09-12T14:30:00Z')
  })
})

describe('A delivery photo is evidence being captured, not a document edited (§P)', () => {
  const dispatched = async () => {
    const created = await repos.documents.createDraft(
      { ...draft(), type: 'waybill', totalMinor: 0, lineItems: [] },
      ctx('p1'),
    )
    await repos.documents.issue(
      created.id,
      { reference: 'WAY-0001', frozenLabels: freezeLabels({ locale: 'EN-NG' }, 'waybill'), totalMinor: 0 },
      ctx('p2'),
    )
    await repos.documents.transition(created.id, 'dispatched', ctx('p3'))
    return created.id
  }

  it('attaches to an ISSUED delivery, which updateDraft would refuse', async () => {
    const id = await dispatched()
    const updated = await repos.documents.attachDeliveryPhoto(id, 'ast_1', ctx('photo-1'))
    expect(updated.deliveryPhotoAssetId).toBe('ast_1')
    expect(updated.status).toBe('dispatched')
    // Evidence captured, not a document edited: nothing else moved.
    expect(updated.issuedReference).toBe('WAY-0001')
  })

  it('refuses a delivery already signed for', async () => {
    const id = await dispatched()
    await repos.documents.signDelivery(
      id,
      {
        signerName: 'Bisi Adeyemi',
        signedAt: '2026-09-12T14:30:00Z',
        signerSignatureAssetId: 'ast_sig',
      },
      ctx('sign-1'),
    )

    await expect(
      repos.documents.attachDeliveryPhoto(id, 'ast_late', ctx('photo-1')),
    ).rejects.toThrow(RepositoryError)

    const after = await repos.documents.get(ACME, id)
    expect(after?.deliveryPhotoAssetId).toBeUndefined()
  })

  it('refuses a draft, which is nothing to be evidence of yet', async () => {
    const created = await repos.documents.createDraft(
      { ...draft(), type: 'waybill', totalMinor: 0, lineItems: [] },
      ctx('p1'),
    )
    await expect(
      repos.documents.attachDeliveryPhoto(created.id, 'ast_1', ctx('photo-1')),
    ).rejects.toThrow(RepositoryError)
  })

  it('replaces the reference, leaving the old asset alone (§P)', async () => {
    const id = await dispatched()
    await repos.documents.attachDeliveryPhoto(id, 'ast_1', ctx('photo-1'))
    const updated = await repos.documents.attachDeliveryPhoto(id, 'ast_2', ctx('photo-2'))
    expect(updated.deliveryPhotoAssetId).toBe('ast_2')
  })

  it('attaches once however often the same tap is replayed (§M)', async () => {
    const id = await dispatched()
    for (const _ of [1, 2, 3]) {
      await repos.documents.attachDeliveryPhoto(id, 'ast_1', ctx('photo-1'))
    }
    const after = await repos.documents.get(ACME, id)
    expect(after?.deliveryPhotoAssetId).toBe('ast_1')
  })
})

describe('Public-link tokens: only the hash, and one per document (§P)', () => {
  const minted = (over: Record<string, unknown> = {}) => ({
    documentId: 'doc_1',
    companyId: ACME,
    tokenHash: 'a'.repeat(64),
    expiresAt: '2026-09-27T00:00:00Z',
    ...over,
  })

  it('stores a token and reads it back', async () => {
    await repos.linkTokens.mint(minted(), ctx('link-1'))
    const row = await repos.linkTokens.get(ACME, 'doc_1')
    expect(row?.tokenHash).toBe('a'.repeat(64))
    expect(row?.consumedAt).toBeUndefined()
  })

  it('replaces the live token, so one link per document (§P)', async () => {
    await repos.linkTokens.mint(minted(), ctx('link-1'))
    await repos.linkTokens.mint(minted({ tokenHash: 'b'.repeat(64) }), ctx('link-2'))

    // Two live links would mean two ways in and only one of them revocable.
    expect(await count('linkTokens')).toBe(1)
    expect((await repos.linkTokens.get(ACME, 'doc_1'))?.tokenHash).toBe('b'.repeat(64))
  })

  it('mints once however often the same tap is replayed (§M)', async () => {
    for (const _ of [1, 2, 3]) await repos.linkTokens.mint(minted(), ctx('link-1'))
    expect(await count('linkTokens')).toBe(1)
  })

  it('never returns another company token', async () => {
    await repos.linkTokens.mint(minted(), ctx('link-1'))
    expect(await repos.linkTokens.get(RIVAL, 'doc_1')).toBeNull()
  })

  it('holds nothing that could be turned back into a link', async () => {
    await repos.linkTokens.mint(minted(), ctx('link-1'))
    // Only the hash: a leaked row cannot open a link.
    expect(await linkTokenFields()).toEqual(['companyId', 'documentId', 'expiresAt', 'tokenHash'])
  })
})

describe('An asset is evidence: written once, never changed (§P)', () => {
  const mark = {
    companyId: ACME,
    kind: 'signature' as const,
    dataUrl: 'data:image/svg+xml,%3Csvg%2F%3E',
    createdAt: '2026-09-12T14:30:00Z',
  }

  it('stores once however often the same draw is replayed (§M)', async () => {
    for (const _ of [1, 2, 3]) await repos.assets.store(mark, ctx('ast-1'))
    expect(await count('assets')).toBe(1)
  })

  it('offers no way to CHANGE one', () => {
    // Drawing again makes a NEW asset, so an issued document's mark cannot
    // change under it (Rule #5). There is no update here, and never will be.
    expect(Object.keys(repos.assets)).not.toContain('update')
    expect(Object.keys(repos.assets).sort()).toEqual(['bytes', 'discard', 'get', 'list', 'listDrawn', 'store'])
  })

  /** What opens the app must not read hundreds of screenshots to do it. */
  it('lists what is drawn without the pages of enquiries, and still counts them', async () => {
    const put = (kind: 'signature' | 'request_page', body: string) =>
      repos.assets.store(
        { companyId: ACME, kind, dataUrl: `data:image/png;base64,${body}`, createdAt: '2026-12-20T09:00:00.000Z' },
        ctx(`${kind}.${body}`),
      )
    const before = await repos.assets.bytes(ACME)
    const mark = await put('signature', 'AAAA')
    const shot = await put('request_page', 'BBBBBBBB')
    const drawn = (await repos.assets.listDrawn(ACME)).map((asset) => asset.id)
    expect(drawn).toContain(mark.id)
    expect(drawn).not.toContain(shot.id)
    expect((await repos.assets.get(shot.id))?.dataUrl).toContain('BBBBBBBB')
    expect((await repos.assets.bytes(ACME)) - before).toBe(9)
  })

  it('refuses to discard a signature, a logo, a photo — anything but a page', async () => {
    /*
     * `discard` exists for ONE kind: the screenshots of an enquiry, which
     * deleting a request has to take with it (the owner's decision of 22 Dec
     * 2026). Everything else in this table is evidence or identity under
     * something a customer already holds, and this is where that is enforced
     * rather than remembered.
     *
     * Asserted per kind rather than once, because the rule is about the KIND
     * and a check against the wrong one would still pass a single case.
     */
    for (const kind of ['signature', 'delivery_photo', 'expense_photo', 'logo', 'item_photo'] as const) {
      const stored = await repos.assets.store({ ...mark, kind }, ctx(`keep-${kind}`))
      await expect(repos.assets.discard(stored.id, ctx(`drop-${kind}`))).rejects.toThrow(
        /request page/i,
      )
      expect(await repos.assets.get(stored.id)).not.toBeNull()
    }
  })

  it('gives a page image back byte for byte, however big it is', async () => {
    // A screenshot of an email is the document somebody re-reads a week
    // later; a column that truncates it, or an encoding that mangles it,
    // loses the only copy. Half a megabyte of base64 is a real page.
    const big = `data:image/jpeg;base64,${'QUJDREVGR0g='.repeat(50_000)}`
    const page = await repos.assets.store({ ...mark, kind: 'request_page', dataUrl: big }, ctx('big'))

    const read = await repos.assets.get(page.id)
    expect(read?.dataUrl).toBe(big)
    expect((await repos.assets.list(ACME)).find((one) => one.id === page.id)?.dataUrl).toBe(big)
  })

  it('discards a request page, because a deleted request must leave none behind', async () => {
    const page = await repos.assets.store(
      { ...mark, kind: 'request_page', dataUrl: 'data:image/jpeg;base64,AAAA' },
      ctx('page-1'),
    )
    await repos.assets.discard(page.id, ctx('page-drop'))
    expect(await repos.assets.get(page.id)).toBeNull()
  })

  it('never returns another company assets', async () => {
    await repos.assets.store(mark, ctx('ast-1'))
    await repos.assets.store({ ...mark, companyId: RIVAL }, ctx('ast-2'))
    expect(await repos.assets.list(ACME)).toHaveLength(1)
  })
})

describe('Every read is company-scoped', () => {
  it('never returns another company rows', async () => {
    await repos.customers.create({ companyId: RIVAL, kind: 'person', name: 'Theirs', labels: [] }, ctx('r1'))
    const theirs = await repos.documents.createDraft(draft(RIVAL), ctx('r2'))

    expect(await repos.customers.list(ACME)).toEqual([])
    expect(await repos.documents.listByType(ACME, 'invoice')).toEqual([])
    expect(await repos.customers.search(ACME, 'Theirs')).toEqual([])
    // Asked for by id, across the boundary — the row exists, and is still
    // invisible from here.
    expect(await count('documents')).toBe(1)
    expect(await repos.documents.get(ACME, theirs.id)).toBeNull()
  })
})

describe('The catalogue builds itself from what gets typed (§L2)', () => {
  it('remembers a new item and counts the next use', async () => {
    const first = await repos.items.remember(
      { companyId: ACME, name: 'Cement', lastPrice: money('NGN', 500_000) },
      ctx('i1'),
    )
    expect(first.timesUsed).toBe(1)

    const again = await repos.items.remember(
      { companyId: ACME, name: 'cement', lastPrice: money('NGN', 550_000) },
      ctx('i2'),
    )
    expect(again.id).toBe(first.id)
    expect(again.timesUsed).toBe(2)
    expect(again.lastPrice).toEqual(money('NGN', 550_000))
  })

  it('keeps the barcode of an item used again without scanning it', async () => {
    await repos.items.remember({ companyId: ACME, name: 'Cement', barcode: '5901234123457' }, ctx('i1'))
    await repos.items.remember({ companyId: ACME, name: 'Cement' }, ctx('i2'))
    expect((await repos.items.list(ACME))[0]?.barcode).toBe('5901234123457')
  })

  it('suggests by prefix, scoped to the company', async () => {
    await repos.items.remember({ companyId: ACME, name: 'Cement' }, ctx('i3'))
    await repos.items.remember({ companyId: RIVAL, name: 'Cement' }, ctx('i4'))

    expect((await repos.items.suggest(ACME, 'cem')).map((i) => i.name)).toEqual(['Cement'])
    expect(await repos.items.suggest(ACME, '')).toEqual([])
  })
})

describe('What can be changed or deleted, and what cannot', () => {
  const okoro = () =>
    repos.customers.create({ companyId: ACME, kind: 'company', name: 'Okoro', phone: '0803', labels: [] }, ctx('c'))
  const left = async () => (await repos.customers.list(ACME)).length

  it('clears a detail that is emptied, and leaves the rest', async () => {
    const { id } = await okoro()
    await repos.customers.update(id, { name: 'Okoro & Sons', phone: undefined }, ctx('c-edit'))
    const now = await repos.customers.get(ACME, id)
    expect(now).toMatchObject({ name: 'Okoro & Sons', kind: 'company' })
    expect(now).not.toHaveProperty('phone')
  })

  it('deletes a customer nothing was made for, once', async () => {
    const { id } = await okoro()
    await repos.customers.remove(ACME, id, ctx('c-gone'))
    await repos.customers.remove(ACME, id, ctx('c-gone'))
    expect(await left()).toBe(0)
  })

  it('keeps a customer a document names, and one another company has', async () => {
    const { id } = await okoro()
    await repos.customers.remove(RIVAL, id, ctx('c-rival'))
    await repos.documents.createDraft({ ...draft(), customerId: id }, ctx('d'))
    await expect(repos.customers.remove(ACME, id, ctx('c-gone'))).rejects.toThrow(/cannot be deleted/)
    expect(await left()).toBe(1)
  })

  it('throws away a draft, and its enquiry is unanswered again', async () => {
    const quote = await repos.documents.createDraft({ ...draft(), type: 'quotation' }, ctx('d'))
    const request = await repos.requests.create(
      { companyId: ACME, receivedAt: '2026-12-20', changedAt: '2026-12-20T09:00:00Z', lineItems: [], pages: [] },
      ctx('r'),
    )
    await repos.requests.update(request.id, { quotationId: quote.id }, ctx('r-quoted'))
    await repos.documents.discardDraft(quote.id, ctx('d-gone'))
    expect(await repos.documents.get(ACME, quote.id)).toBeNull()
    expect(await repos.requests.get(ACME, request.id)).not.toHaveProperty('quotationId')
  })

  it('makes one again that was thrown away, under the same key', async () => {
    const first = await repos.documents.createDraft(draft(), ctx('conv:quo:invoice'))
    await repos.documents.discardDraft(first.id, ctx('gone'))
    const again = await repos.documents.createDraft(draft(), ctx('conv:quo:invoice'))
    expect(await repos.documents.get(ACME, again.id)).toMatchObject({ id: again.id, status: 'draft' })
  })

  it('keeps why something has not gone on the issued order, and changes nothing else', async () => {
    const made = await repos.documents.createDraft(draft(), ctx('d'))
    await expect(repos.documents.noteDelivery(made.id, 'l1', 'Out of stock', ctx('n0'))).rejects.toThrow(/not been issued/)
    const issued = await repos.documents.issue(
      made.id,
      { reference: 'INV-1', frozenLabels: freezeLabels({ locale: 'EN-NG' }, 'invoice'), totalMinor: 1 },
      ctx('i'),
    )
    await repos.documents.noteDelivery(made.id, 'l1', ' Out of stock ', ctx('n1'))
    expect(await repos.documents.get(ACME, made.id)).toEqual({ ...issued, deliveryNotes: { l1: 'Out of stock' } })
    await repos.documents.noteDelivery(made.id, 'l1', '', ctx('n2'))
    expect((await repos.documents.get(ACME, made.id))?.deliveryNotes).toEqual({})
  })

  it('keeps that an invoice has nothing to deliver, until that is taken back', async () => {
    const made = await repos.documents.createDraft(draft(), ctx('d'))
    await expect(repos.documents.setNothingToDeliver(made.id, true, ctx('n0'))).rejects.toThrow(/not been issued/)
    const issued = await repos.documents.issue(made.id, { reference: 'INV-1', frozenLabels: freezeLabels({ locale: 'EN-NG' }, 'invoice'), totalMinor: 1 }, ctx('i'))
    await repos.documents.setNothingToDeliver(made.id, true, ctx('n1'))
    expect(await repos.documents.get(ACME, made.id)).toEqual({ ...issued, nothingToDeliver: true })
    await repos.documents.setNothingToDeliver(made.id, false, ctx('n2'))
    expect((await repos.documents.get(ACME, made.id))?.nothingToDeliver).toBe(false)
  })

  it('keeps what a waybill said was still to follow', async () => {
    const issue = async (key: string, stillToFollow?: { description: string; quantityMilli: number }[]) => {
      const made = await repos.documents.createDraft({ ...draft(), type: 'waybill', totalMinor: 0 }, ctx(key))
      await repos.documents.issue(
        made.id,
        { reference: key, frozenLabels: freezeLabels({ locale: 'EN-NG' }, 'waybill'), totalMinor: 0, ...(stillToFollow === undefined ? {} : { stillToFollow }) },
        ctx(`${key}-i`),
      )
      return (await repos.documents.get(ACME, made.id))?.stillToFollow
    }
    expect(await issue('W1', [{ description: 'Cement', quantityMilli: 1000 }])).toEqual([{ description: 'Cement', quantityMilli: 1000 }])
    // Nothing left is something it said. Saying nothing is not.
    expect(await issue('W2', [])).toEqual([])
    expect(await issue('W3')).toBeUndefined()
  })

  it('never deletes an issued document (Rule #5)', async () => {
    const made = await repos.documents.createDraft(draft(), ctx('d'))
    await repos.documents.issue(
      made.id,
      { reference: 'INV-1', frozenLabels: freezeLabels({ locale: 'EN-NG' }, 'invoice'), totalMinor: 1 },
      ctx('d-issue'),
    )
    await expect(repos.documents.discardDraft(made.id, ctx('d-gone'))).rejects.toThrow(/Only a draft/)
    expect(await repos.documents.get(ACME, made.id)).not.toBeNull()
  })

  it('changes an expense whole, and deletes it; and takes an item off the list', async () => {
    const spent = await repos.expenses.create(
      { companyId: ACME, amount: money('NGN', 500), spentOn: '2026-12-01', description: 'Fuel', category: 'Van' },
      ctx('e'),
    )
    const { category: _gone, ...rest } = spent
    await repos.expenses.replace({ ...rest, amount: money('NGN', 700) }, ctx('e-edit'))
    expect(await repos.expenses.list(ACME)).toEqual([{ ...rest, amount: money('NGN', 700) }])
    await repos.expenses.remove(spent.id, ctx('e-gone'))
    expect(await repos.expenses.list(ACME)).toEqual([])

    const item = await repos.items.remember({ companyId: ACME, name: 'Cement' }, ctx('i'))
    await repos.items.remove(item.id, ctx('i-gone'))
    expect(await repos.items.list(ACME)).toEqual([])
  })
})

describe('Nothing vanishes silently (owner, 1 Jan 2027)', () => {
  const okoro = () => repos.customers.create({ companyId: ACME, kind: 'company', name: 'Okoro', phone: '0803', labels: ['Wholesale'] }, ctx('c'))
  const issued = async (type: 'invoice' | 'waybill', customerId: string) => {
    const made = await repos.documents.createDraft({ ...draft(), type, customerId }, ctx(type))
    return repos.documents.issue(made.id, { reference: `${type}-1`, frozenLabels: freezeLabels({ locale: 'EN-NG' }, type), totalMinor: 500 }, ctx(`${type}-issue`))
  }

  it('puts back every kind of thing exactly as it was', async () => {
    const customer = await okoro()
    const made = await repos.documents.createDraft({ ...draft(), customerId: customer.id, referenceOverride: 'QUO-77', terms: 'Cash' }, ctx('d'))
    const item = await repos.items.remember({ companyId: ACME, name: 'Cement', unit: 'bag', lastPrice: money('NGN', 500) }, ctx('i'))
    const spent = await repos.expenses.create({ companyId: ACME, amount: money('NGN', 500), spentOn: '2026-12-01', description: 'Fuel' }, ctx('e'))
    const asked = await repos.requests.create(
      { companyId: ACME, receivedAt: '2026-12-20', changedAt: '2026-12-20T09:00:00Z', lineItems: [], pages: [{ id: 'p', text: 'RFQ 1', addedAt: '2026-12-20' }], customerId: customer.id, quotationId: made.id },
      ctx('r'),
    )
    const all = async () => ({
      customers: await repos.customers.list(ACME), documents: await repos.documents.listByType(ACME, 'invoice'), items: await repos.items.list(ACME),
      expenses: await repos.expenses.list(ACME), requests: await repos.requests.list(ACME),
    })
    const before = await all()

    await repos.documents.discardDraft(made.id, ctx('1'))
    await repos.customers.remove(ACME, customer.id, ctx('2'))
    await repos.items.remove(item.id, ctx('3'))
    await repos.expenses.remove(spent.id, ctx('4'))
    await repos.requests.remove(asked.id, ctx('5'))
    expect(Object.values(await all()).flat()).toEqual([])
    expect((await repos.bin.list(ACME)).map(({ kind, name, sort }) => [kind, name, sort])).toEqual([
      ['requests', 'REQ-0001', 'request'], ['expenses', 'Fuel', undefined], ['items', 'Cement', undefined], ['customers', 'Okoro', undefined], ['documents', 'QUO-77', 'invoice'],
    ])
    expect(await repos.bin.list(RIVAL)).toEqual([])

    for (const id of [asked.id, spent.id, item.id, customer.id, made.id]) await repos.bin.restore(ACME, id, ctx(`back ${id}`))
    const { requests, ...rest } = await all()
    const { requests: asThen, ...then } = before
    expect(rest).toEqual(then)
    // Put back before what answers it was: joined up again when that came.
    expect(requests).toMatchObject(asThen.map(({ customerId: _c, changedAt: _a, ...row }) => row))
    expect(await repos.bin.list(ACME)).toEqual([])
    await repos.bin.restore(ACME, item.id, ctx('again'))
    expect(await repos.items.list(ACME)).toHaveLength(1)
  })

  it('brings a draft back with the customer deleted after it', async () => {
    const customer = await okoro()
    const made = await repos.documents.createDraft({ ...draft(), customerId: customer.id }, ctx('d'))
    await repos.documents.discardDraft(made.id, ctx('1'))
    await repos.customers.remove(ACME, customer.id, ctx('2'))
    await repos.bin.restore(ACME, made.id, ctx('3'))
    expect((await repos.documents.get(ACME, made.id))?.customerId).toBe(customer.id)
    expect((await repos.customers.list(ACME)).map(({ name, phone }) => [name, phone])).toEqual([['Okoro', '0803']])
  })

  it('keeps a payment link taken off, and not one written over', async () => {
    const link = (value: string) => ({ provider: 'paypal', value })
    await repos.companies.update(ACME, { paymentLinks: [link('a')] as never }, ctx('1'))
    await repos.companies.update(ACME, { paymentLinks: [link('b')] as never }, ctx('2'))
    expect(await repos.bin.list(ACME)).toEqual([])
    await repos.companies.update(ACME, { paymentLinks: [] }, ctx('3'))
    await repos.bin.restore(ACME, (await repos.bin.list(ACME))[0]?.id ?? '', ctx('4'))
    expect((await repos.companies.get(ACME))?.paymentLinks).toEqual([link('b')])
  })

  it('keeps nothing of a draft nobody put anything on', async () => {
    const { lineItems: _gone, ...bare } = draft()
    const { id } = await repos.documents.createDraft({ ...bare, lineItems: [] }, ctx('d'))
    await repos.documents.discardDraft(id, ctx('1'))
    expect(await repos.bin.list(ACME)).toEqual([])
    expect(await repos.bin.activity(ACME)).toEqual([])
  })

  it('cancels what was issued with its reason, and never takes it away', async () => {
    const customer = await okoro()
    const waybill = await issued('waybill', customer.id)
    await expect(repos.documents.discardDraft(waybill.id, ctx('gone'))).rejects.toThrow()
    const after = await repos.documents.transition(waybill.id, 'void', { ...ctx('v'), reason: 'Goods came back' })
    expect(after).toMatchObject({ ...waybill, status: 'void', cancelReason: 'Goods came back' })
    expect(after.cancelledAt).toBeDefined()
    expect((await repos.documents.get(ACME, waybill.id))?.cancelReason).toBe('Goods came back')
    expect(await repos.bin.list(ACME)).toEqual([])
    expect((await repos.bin.activity(ACME))[0]).toMatchObject({ action: 'cancelled', kind: 'documents', sort: 'waybill', name: 'waybill-1', reason: 'Goods came back' })
  })

  it('writes every one down, and has nothing that could change a line', async () => {
    const customer = await okoro()
    const bill = await issued('invoice', customer.id)
    const paid = await repos.payments.record(
      { customerId: customer.id, amount: money('NGN', 500), paidAt: '2026-12-02T10:00:00Z', method: 'cash', source: 'manual', allocations: [{ id: 'a', paymentId: '', invoiceId: bill.id, amount: money('NGN', 500) }] },
      ctx('p'),
    )
    await repos.payments.reverse(paid.id, { ...ctx('pr'), reason: 'Typed twice' })
    const item = await repos.items.remember({ companyId: ACME, name: 'Cement' }, ctx('i'))
    await repos.items.remove(item.id, ctx('1'))
    await repos.bin.restore(ACME, item.id, ctx('2'))
    await repos.items.remove(item.id, ctx('3'))
    await repos.bin.empty(ACME, ctx('4'))
    expect((await repos.bin.activity(ACME)).map(({ action, kind, name, reason }) => [action, kind, name, reason])).toEqual([
      ['emptied', 'bin', '1', undefined], ['deleted', 'items', 'Cement', undefined], ['restored', 'items', 'Cement', undefined], ['deleted', 'items', 'Cement', undefined], ['cancelled', 'payments', 'invoice-1', 'Typed twice'],
    ])
    expect(Object.keys(repos.bin).sort()).toEqual(['activity', 'empty', 'list', 'restore'])
  })
})

describe('Search matches the frozen label as well as the type (§D.3)', () => {
  it('finds an issued document by its frozen printed title', async () => {
    const created = await repos.documents.createDraft({ ...draft(), type: 'waybill' }, ctx('s1'))
    await repos.documents.issue(
      created.id,
      {
        reference: 'WAY-0001',
        frozenLabels: freezeLabels({ locale: 'EN-NG' }, 'waybill'),
        totalMinor: 0,
      },
      ctx('s1-issue'),
    )

    expect((await repos.documents.search(ACME, 'waybill')).map((d) => d.issuedReference)).toEqual([
      'WAY-0001',
    ])
    expect(await repos.documents.search(ACME, 'WAY-0001')).toHaveLength(1)
  })
})

/**
 * THE ENQUIRY INBOX, against both stores (the owner's decision of 22 Dec 2026).
 *
 * Every one of these is about the STORE's promises rather than a screen's: the
 * number is minted in here, the images go when the record goes, and a company
 * never sees another's enquiries. The same suite runs in memory and on
 * SQLite, because a rule that holds in the demo and not on the phone is not a
 * rule.
 */
describe('Requests are numbered, scoped and deleted whole', () => {
  const enquiry = (companyId = ACME) => ({
    companyId,
    receivedAt: '2026-12-20',
    changedAt: '2026-12-20T09:00:00Z',
    lineItems: [{ description: 'Hex bolt M12', quantityMilli: quantity(200) }],
    pages: [],
  })

  it('numbers the first one REQ-0001 and counts up', async () => {
    const first = await repos.requests.create(enquiry(), ctx('req-1'))
    const second = await repos.requests.create(enquiry(), ctx('req-2'))
    expect(first.number).toBe('REQ-0001')
    expect(second.number).toBe('REQ-0002')
  })

  it('never hands out a number a deleted request had', async () => {
    const first = await repos.requests.create(enquiry(), ctx('req-1'))
    const second = await repos.requests.create(enquiry(), ctx('req-2'))
    await repos.requests.remove(second.id, ctx('req-2-gone'))

    // The count is one. The next number is still three: somebody may have
    // REQ-0002 written on a quotation they sent.
    expect((await repos.requests.create(enquiry(), ctx('req-3'))).number).toBe('REQ-0003')
    expect(first.number).toBe('REQ-0001')
  })

  it("numbers each company's inbox on its own", async () => {
    await repos.requests.create(enquiry(ACME), ctx('a-1'))
    const rival = await repos.requests.create(enquiry(RIVAL), ctx('r-1'))
    // Not REQ-0002: the rival's inbox is their own, and a number that counted
    // across companies would leak how many enquiries somebody else has.
    expect(rival.number).toBe('REQ-0001')
  })

  it('creates once however often the same add is replayed (§M)', async () => {
    for (const _ of [1, 2, 3]) await repos.requests.create(enquiry(), ctx('req-same'))
    expect(await repos.requests.list(ACME)).toHaveLength(1)
  })

  it("never returns another company's enquiries", async () => {
    await repos.requests.create(enquiry(ACME), ctx('a-1'))
    await repos.requests.create(enquiry(RIVAL), ctx('r-1'))
    expect(await repos.requests.list(ACME)).toHaveLength(1)
    const mine = (await repos.requests.list(ACME))[0]
    expect(await repos.requests.get(RIVAL, mine?.id ?? '')).toBeNull()
  })

  it('remembers that who it is from was left blank', async () => {
    const { id } = await repos.requests.create(enquiry(), ctx('req-1'))
    expect(await repos.requests.get(ACME, id)).not.toHaveProperty('buyerName')
    await repos.requests.update(id, { buyerName: '' }, ctx('req-1-later'))
    expect((await repos.requests.get(ACME, id))?.buyerName).toBe('')
  })

  it('refuses to rename a request, because its number is its name', async () => {
    const created = await repos.requests.create(enquiry(), ctx('req-1'))
    const patched = await repos.requests.update(
      created.id,
      { number: 'REQ-9999', buyerReference: '080743' },
      ctx('req-1-patch'),
    )
    expect(patched.number).toBe('REQ-0001')
    expect(patched.buyerReference).toBe('080743')
  })

  it('lets go of a contact, and keeps a page that is only words', async () => {
    const created = await repos.requests.create(
      {
        ...enquiry(),
        customerId: 'cus_1',
        pages: [{ id: 'pg_words', text: 'pasted from an email', addedAt: '2026-12-20T09:00:00Z' }],
      },
      ctx('req-1'),
    )
    expect(created.customerId).toBe('cus_1')
    await repos.requests.update(
      created.id,
      { buyerName: 'Warri Marine', customerId: undefined },
      ctx('req-1-who'),
    )
    const read = await repos.requests.get(ACME, created.id)
    expect(read?.customerId).toBeUndefined()
    expect(read?.buyerName).toBe('Warri Marine')
    expect(read?.pages[0]?.text).toBe('pasted from an email')
    // And a patch that does not mention the contact leaves it alone.
    const other = await repos.requests.create({ ...enquiry(), customerId: 'cus_1' }, ctx('req-2'))
    await repos.requests.update(other.id, { buyerName: 'x' }, ctx('req-2-who'))
    expect((await repos.requests.get(ACME, other.id))?.customerId).toBe('cus_1')
    await repos.requests.remove(created.id, ctx('req-1-gone'))
    expect(await repos.requests.get(ACME, created.id)).toBeNull()
  })

  it('keeps the page images while it can come back, and leaves nothing behind after', async () => {
    const image = await repos.assets.store(
      {
        companyId: ACME,
        kind: 'request_page',
        dataUrl: 'data:image/jpeg;base64,AAAA',
        createdAt: '2026-12-20T09:00:00Z',
      },
      ctx('img-1'),
    )
    const created = await repos.requests.create(
      {
        ...enquiry(),
        pages: [
          {
            id: 'pg_1',
            assetId: image.id,
            fingerprint: 'abc',
            text: 'RFQ 080743',
            addedAt: '2026-12-20',
          },
        ],
      },
      ctx('req-1'),
    )

    await repos.requests.remove(created.id, ctx('req-1-gone'))

    expect(await repos.requests.get(ACME, created.id)).toBeNull()
    expect(await repos.assets.get(image.id)).not.toBeNull()
    await repos.bin.empty(ACME, ctx('emptied'))
    // The picture is what the phone fills up with when this is forgotten.
    expect(await repos.assets.get(image.id)).toBeNull()
  })

  it('takes the file it came from with it, and nobody else’s', async () => {
    const store = (key: string, kind: 'request_page' | 'signature') =>
      repos.assets.store({ companyId: ACME, kind, dataUrl: 'data:application/pdf;base64,JVBERg==', createdAt: 'x' }, ctx(key))
    const file = await store('file', 'request_page')
    const mine = await store('mine', 'signature')
    const page = (id: string) => ({
      id,
      text: 'words',
      addedAt: '2026-12-20',
      file: { name: 'rfq.pdf', type: 'application/pdf', assetId: file.id },
    })
    const made = await repos.requests.create({ ...enquiry(), pages: [page('a'), page('b')] }, ctx('req-1'))
    expect((await repos.requests.get(ACME, made.id))?.pages[1]?.file?.name).toBe('rfq.pdf')
    await repos.requests.remove(made.id, ctx('gone'))
    await repos.bin.empty(ACME, ctx('emptied'))
    expect((await repos.assets.list(ACME)).map((asset) => asset.id)).toEqual([mine.id])
  })

  it('treats deleting a request that is already gone as done', async () => {
    const created = await repos.requests.create(enquiry(), ctx('req-1'))
    await repos.requests.remove(created.id, ctx('gone-1'))
    await expect(repos.requests.remove(created.id, ctx('gone-2'))).resolves.toBeUndefined()
  })
})

}
