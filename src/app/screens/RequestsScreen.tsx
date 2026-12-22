/**
 * THE ENQUIRY INBOX, wired (the owner's decision of 22 Dec 2026).
 *
 * Two screens: the list, which is a root destination and keeps the nav, and
 * one request, which is a detail screen and does not (`paths.ts`).
 *
 * The screens know nothing about storage: everything here goes through
 * `useAppData`'s actions, which go through the repositories (CLAUDE.md). The
 * NUMBER in particular is never computed here — it comes back from the store
 * that minted it inside the write.
 */

import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'

import { useCompany } from '../context'
import { useAppData } from '../store'
import { REQUESTS, documentPath, editDocumentPath, requestPath } from '../paths'
import { PageHeader } from '../../ui'
import { format } from '../../domain/locale/data/strings'
import { RequestList } from '../../features/requests/RequestList'
import { RequestDetail } from '../../features/requests/RequestDetail'
import { AddRequestSheet, type AddedPage } from '../../features/requests/AddRequestSheet'
import { readRfq } from '../../features/requests/rfq'
import { quotationFromRequest } from '../../domain/requests/convert'
import type { RequestPage, RequestRecord } from '../../domain/requests/types'
import type { DocumentRecord } from '../../data/repositories'
import { todayIso } from '../../domain/dates/calendar'

/** The quotations a request can be answered by — the only documents it reads. */
const quotationsOf = (documents: readonly DocumentRecord[]): readonly DocumentRecord[] =>
  documents.filter((document) => document.type === 'quotation')

/**
 * A page, ready to store: the image goes to the asset store and the row keeps
 * its id, its fingerprint and its text.
 *
 * `storeAsset` is the same call a signature and a delivery photo make — one
 * place where images live — but with the one kind this build can delete.
 */
async function pageOf(
  added: AddedPage,
  store: (dataUrl: string) => Promise<{ id: string }>,
  at: string,
): Promise<RequestPage | null> {
  if (added.dataUrl === undefined) return null
  const asset = await store(added.dataUrl)
  return {
    id: `pg_${asset.id}`,
    assetId: asset.id,
    text: added.text,
    addedAt: at,
    ...(added.fingerprint === undefined ? {} : { fingerprint: added.fingerprint }),
  }
}

export function RequestsScreen({ today = todayIso() }: { today?: string }) {
  const { strings, profile } = useCompany()
  const { requests, documents, customers, loading, actions } = useAppData()
  const navigate = useNavigate()
  const [adding, setAdding] = useState(false)
  const [note, setNote] = useState<string | null>(null)

  const quotations = useMemo(() => quotationsOf(documents), [documents])
  const nameOf = (customerId: string | undefined): string | undefined =>
    customers.find((customer) => customer.id === customerId)?.name

  /** What a new enquiry knows about itself, read off the page it arrived on. */
  const addFrom = async (added: AddedPage): Promise<void> => {
    const reading = readRfq(added.text, profile)
    const now = new Date().toISOString()
    const page = await pageOf(added, (dataUrl) => actions.storeAsset('request_page', dataUrl), now)
    const match = customers.find(
      (customer) =>
        reading.buyerName !== undefined &&
        customer.name.toLocaleLowerCase() === reading.buyerName.toLocaleLowerCase(),
    )

    const created = await actions.addRequest({
      receivedAt: today,
      changedAt: now,
      lineItems: reading.lineItems,
      pages: page === null ? [] : [page],
      ...(reading.buyerName === undefined ? {} : { buyerName: reading.buyerName }),
      ...(match === undefined ? {} : { customerId: match.id }),
      ...(reading.buyerReference === undefined
        ? {}
        : { buyerReference: reading.buyerReference }),
      ...(reading.deadlineAt === undefined ? {} : { deadlineAt: reading.deadlineAt }),
      ...(reading.deliveryLocation === undefined
        ? {}
        : { deliveryLocation: reading.deliveryLocation }),
    })
    setAdding(false)
    // Straight to it: the owner just added this, so this is what they want.
    navigate(requestPath(created.id))
  }

  /** The owner's other answer to "you already have this": another page of it. */
  const addToExisting = async (request: RequestRecord, added: AddedPage): Promise<void> => {
    const now = new Date().toISOString()
    const page = await pageOf(added, (dataUrl) => actions.storeAsset('request_page', dataUrl), now)
    const reading = readRfq(added.text, profile)
    await actions.updateRequest(request.id, {
      pages: page === null ? request.pages : [...request.pages, page],
      changedAt: now,
      // A later page often carries lines the first one did not.
      lineItems: [...request.lineItems, ...reading.lineItems],
    })
    setAdding(false)
    setNote(format(strings.requests.pageAdded, { number: request.number }))
    navigate(requestPath(request.id))
  }

  return (
    <>
      <RequestList
        requests={loading ? null : requests}
        quotations={quotations}
        nameOf={nameOf}
        today={today}
        onOpen={(request) => navigate(requestPath(request.id))}
        onAdd={() => setAdding(true)}
      />

      {note !== null && (
        <p role="status" className="px-4 pb-2 text-xs opacity-70">
          {note}
        </p>
      )}

      {adding && (
        // Clear of the floating nav, which covers whatever is under it.
        <div className="px-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))]">
          <AddRequestSheet
            requests={requests}
            onCancel={() => setAdding(false)}
            onAdd={(page) => void addFrom(page)}
            onAddToExisting={(request, page) => void addToExisting(request, page)}
          />
        </div>
      )}
    </>
  )
}

export function RequestScreen({ today = todayIso() }: { today?: string }) {
  const { id } = useParams<{ id: string }>()
  const { strings } = useCompany()
  const { requests, documents, customers, assets, actions } = useAppData()
  const navigate = useNavigate()
  const [adding, setAdding] = useState(false)

  const request = requests.find((row) => row.id === id)
  const quotations = useMemo(() => quotationsOf(documents), [documents])

  if (request === undefined) {
    return (
      <div className="px-4 py-10">
        <PageHeader title={strings.nav.notFound} subtitle={strings.nav.notFoundBody} />
      </div>
    )
  }

  /**
   * MAKING THE QUOTATION — the one thing a request is for.
   *
   * The lines cross with their quantities and the buyer's part numbers, and
   * NO prices: what the goods are worth is the owner's answer, not the
   * buyer's (Rule #3). The link is written on the request, which is the half
   * that decides the status; the quotation's screen reads it back, so each
   * names the other without two copies that can disagree.
   */
  const createQuotation = async (): Promise<void> => {
    const built = quotationFromRequest(request, {
      currency: documents[0]?.currency ?? 'NGN',
      lineId: (index) => `li_${request.id}_${index}`,
    })
    const quotation = await actions.createDraftWithKey(
      {
        type: 'quotation',
        status: 'draft',
        currency: built.currency,
        lineItems: built.lineItems,
        issueDate: today,
        totalMinor: 0,
        ...(built.customerId === undefined ? {} : { customerId: built.customerId }),
      },
      /*
       * Derived, not generated: asking twice for the same request's answer
       * must not make two documents (§M).
       *
       * "answer" rather than the type's name, because a key is machinery and
       * the lint rule is right not to make an exception for machinery that
       * happens to be invisible — the next literal in that shape would be a
       * printed one.
       */
      `request.answer:${request.id}`,
    )
    await actions.updateRequest(request.id, {
      quotationId: quotation.id,
      changedAt: new Date().toISOString(),
    })
    navigate(editDocumentPath(quotation.id))
  }

  return (
    <>
      <RequestDetail
        request={request}
        quotations={quotations}
        referenceOf={(quotationId) =>
          documents.find((document) => document.id === quotationId)?.issuedReference ?? undefined
        }
        imageOf={(assetId) => assets.find((asset) => asset.id === assetId)?.dataUrl}
        customerName={customers.find((customer) => customer.id === request.customerId)?.name}
        today={today}
        onPatch={(patch) => void actions.updateRequest(request.id, patch)}
        onCreateQuotation={() => void createQuotation()}
        onOpenQuotation={(quotationId) => navigate(documentPath(quotationId))}
        onAddPage={() => setAdding(true)}
        onDelete={() => {
          void actions.removeRequest(request.id).then(() => navigate(REQUESTS))
        }}
      />

      {adding && (
        <div className="px-4 pb-4">
          <AddRequestSheet
            requests={requests}
            onCancel={() => setAdding(false)}
            onAdd={(added) => {
              // Adding FROM this request means another page of this request,
              // whatever the reference says — the owner is standing on it.
              void (async () => {
                const now = new Date().toISOString()
                const page = await pageOf(
                  added,
                  (dataUrl) => actions.storeAsset('request_page', dataUrl),
                  now,
                )
                if (page === null) return setAdding(false)
                await actions.updateRequest(request.id, {
                  pages: [...request.pages, page],
                  changedAt: now,
                })
                setAdding(false)
              })()
            }}
            onAddToExisting={(other, added) => {
              void (async () => {
                const now = new Date().toISOString()
                const page = await pageOf(
                  added,
                  (dataUrl) => actions.storeAsset('request_page', dataUrl),
                  now,
                )
                if (page !== null) {
                  await actions.updateRequest(other.id, {
                    pages: [...other.pages, page],
                    changedAt: now,
                  })
                }
                setAdding(false)
                navigate(requestPath(other.id))
              })()
            }}
          />
        </div>
      )}
    </>
  )
}
