/**
 * THE ENQUIRY INBOX, wired (the owner's decision of 22 Dec 2026).
 *
 * The whole interaction is: add picture → done. One tap picks it; everything
 * after that happens by itself — the words are read off the image on the
 * phone, the fields are extracted, the record is numbered, dated, labelled,
 * indexed and checked against what is already there, and the finished request
 * is what appears next. There is no form between the two, and that is the
 * feature rather than a detail of it.
 *
 * What the app may interrupt for is exactly two things, both one tap:
 * a repeated buyer reference, and — only when nothing named anybody — who the
 * enquiry is from. Everything else it could not work out stays blank.
 *
 * The screens know nothing about storage: everything goes through
 * `useAppData`'s actions, which go through the repositories (CLAUDE.md), and
 * the NUMBER comes back from the store that minted it inside the write.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'

import { useCompany } from '../context'
import { useAppData } from '../store'
import { REQUESTS, documentPath, editDocumentPath, requestPath } from '../paths'
import { PageHeader } from '../../ui'
import { format } from '../../domain/locale/data/strings'
import { RequestList } from '../../features/requests/RequestList'
import { RequestDetail } from '../../features/requests/RequestDetail'
import { SourceChooser } from '../../features/requests/SourceChooser'
import { DuplicateReferencePrompt, WhoPrompt } from '../../features/requests/prompts'
import { planIngest, likelyNames, type Landed, type NameOption } from '../../features/requests/ingest'
import { readRfq } from '../../features/requests/rfq'
import { quotationFromRequest } from '../../domain/requests/convert'
import { fingerprintOf } from '../../domain/requests/fingerprint'
import { capturePorts } from '../../features/capture/ports'
import { onShared, takeOneShared } from '../../native/share-target'
import type { RequestPage, RequestRecord } from '../../domain/requests/types'
import type { DocumentRecord } from '../../data/repositories'
import { todayIso } from '../../domain/dates/calendar'

/** The quotations a request can be answered by — the only documents it reads. */
const quotationsOf = (documents: readonly DocumentRecord[]): readonly DocumentRecord[] =>
  documents.filter((document) => document.type === 'quotation')

/**
 * The words on the picture, read ON THE PHONE (§N).
 *
 * A browser has no engine this app is willing to use, so it gets no words —
 * and that is not a failure to report: the record is still made, the picture
 * is still a page, and every field simply stays blank. §N's refusal is a
 * thing the app says, never a thing it works around.
 */
async function wordsOn(dataUrl: string): Promise<Landed> {
  const port = capturePorts().text
  if (port.readImage === undefined) return { dataUrl, text: '' }
  try {
    const captured = await port.readImage({ dataUrl })
    return { dataUrl, text: captured.text, partial: captured.partial }
  } catch {
    // Nothing readable on it — a blurred photo, a picture of a lorry. The
    // page is kept; a person can read it with their own eyes and type what
    // matters. Never an error that throws the picture away.
    return { dataUrl, text: '' }
  }
}

/** A page, ready to store: the image goes to the asset store, the row keeps its text. */
async function pageOf(
  landed: Landed,
  store: (dataUrl: string) => Promise<{ id: string }>,
  at: string,
  fingerprint: string | undefined,
): Promise<RequestPage | null> {
  if (landed.dataUrl === undefined) return null
  const asset = await store(landed.dataUrl)
  return {
    id: `pg_${asset.id}`,
    assetId: asset.id,
    text: landed.text,
    addedAt: at,
    ...(fingerprint === undefined ? {} : { fingerprint }),
  }
}

/** What the inbox is holding mid-gesture, when it has to ask something. */
type Pending =
  | { readonly kind: 'none' }
  | { readonly kind: 'duplicate'; readonly request: RequestRecord; readonly landed: Landed; readonly fingerprint?: string | undefined; readonly reference: string }

export function RequestsScreen({ today = todayIso() }: { today?: string }) {
  const { strings, profile } = useCompany()
  const { requests, documents, customers, loading, actions } = useAppData()
  const navigate = useNavigate()
  const [choosing, setChoosing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState<Pending>({ kind: 'none' })
  const [note, setNote] = useState<string | null>(null)

  const quotations = useMemo(() => quotationsOf(documents), [documents])
  const nameOf = (customerId: string | undefined): string | undefined =>
    customers.find((customer) => customer.id === customerId)?.name

  /** Write the record and go to it. Nothing is asked on the way. */
  const create = async (
    landed: Landed,
    fingerprint: string | undefined,
    customerId: string | undefined,
  ): Promise<void> => {
    const reading = readRfq(landed.text, profile)
    const now = new Date().toISOString()
    const page = await pageOf(
      landed,
      (dataUrl) => actions.storeAsset('request_page', dataUrl),
      now,
      fingerprint,
    )
    const created = await actions.addRequest({
      receivedAt: today,
      changedAt: now,
      lineItems: reading.lineItems,
      pages: page === null ? [] : [page],
      ...(customerId === undefined ? {} : { customerId }),
      ...(reading.buyerName === undefined ? {} : { buyerName: reading.buyerName }),
      ...(reading.buyerReference === undefined ? {} : { buyerReference: reading.buyerReference }),
      ...(reading.deadlineAt === undefined ? {} : { deadlineAt: reading.deadlineAt }),
      ...(reading.deliveryLocation === undefined
        ? {}
        : { deliveryLocation: reading.deliveryLocation }),
    })
    setChoosing(false)
    setPending({ kind: 'none' })
    // Straight to the finished request. No step in between, by design.
    navigate(requestPath(created.id))
  }

  /** Everything between the picture landing and the record existing. */
  const ingest = async (landed: Landed): Promise<void> => {
    setBusy(true)
    try {
      const fingerprint =
        landed.dataUrl === undefined ? null : await fingerprintOf(landed.dataUrl)
      const plan = planIngest({
        landed,
        requests,
        customers,
        profile,
        ...(fingerprint === null ? {} : { fingerprint }),
      })

      if (plan.kind === 'same_image') {
        // Refused, and NAMED: "already added" with no number is a dead end
        // for somebody holding forty screenshots.
        setChoosing(false)
        setNote(format(strings.requests.sameImage, { number: plan.request.number }))
        return
      }
      if (plan.kind === 'same_reference') {
        setPending({
          kind: 'duplicate',
          request: plan.request,
          landed,
          ...(fingerprint === null ? {} : { fingerprint }),
          reference: plan.reading.buyerReference ?? '',
        })
        return
      }
      await create(landed, fingerprint ?? undefined, plan.customerId)
    } finally {
      setBusy(false)
    }
  }

  const ingestRef = useRef(ingest)
  ingestRef.current = ingest

  /*
   * A SCREENSHOT SHARED IN FROM ANOTHER APP — the main route on a phone.
   *
   * Drained on mount, which covers a share that started the app cold, and on
   * announcement, which covers one that arrived while this screen was already
   * open: navigating to a route somebody is already on remounts nothing, so a
   * second share would otherwise sit in the queue unseen.
   *
   * One at a time and in order, because each may ask something — a repeated
   * reference, or who it is from — and two questions at once is the form this
   * whole feature exists not to be.
   */
  const takeShared = useCallback(() => {
    const first = takeOneShared()
    if (first === undefined) return
    // Through a ref, so the subscription is made once rather than torn down
    // and remade on every render — and so the picture is handed to the
    // CURRENT ingest, which knows about the requests that exist now.
    void wordsOn(first).then((landed) => ingestRef.current(landed))
  }, [])

  useEffect(() => {
    takeShared()
    return onShared(takeShared)
  }, [takeShared])

  /** The owner's other answer to "you may already have this". */
  const appendTo = async (request: RequestRecord, landed: Landed, fingerprint?: string) => {
    const now = new Date().toISOString()
    const page = await pageOf(
      landed,
      (dataUrl) => actions.storeAsset('request_page', dataUrl),
      now,
      fingerprint,
    )
    const reading = readRfq(landed.text, profile)
    await actions.updateRequest(request.id, {
      pages: page === null ? request.pages : [...request.pages, page],
      changedAt: now,
      // A later page usually carries lines the first one did not.
      lineItems: [...request.lineItems, ...reading.lineItems],
    })
    setPending({ kind: 'none' })
    setChoosing(false)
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
        onAdd={() => {
          setNote(null)
          setChoosing(true)
        }}
      />

      {note !== null && (
        <p role="alert" className="px-4 pb-2 text-xs text-danger">
          {note}
        </p>
      )}

      {(choosing || pending.kind !== 'none') && (
        // Clear of the floating nav, which covers whatever is under it.
        <div className="px-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))]">
          {pending.kind === 'duplicate' ? (
            <DuplicateReferencePrompt
              request={pending.request}
              reference={pending.reference}
              onAddToThat={() => void appendTo(pending.request, pending.landed, pending.fingerprint)}
              onKeepSeparate={() => {
                // Two orders can genuinely quote the same tender. Keeping it
                // separate is a real answer, not a way out of the question.
                void create(pending.landed, pending.fingerprint, undefined)
              }}
            />
          ) : (
            <SourceChooser
              busy={busy}
              onImage={(dataUrl) => void wordsOn(dataUrl).then(ingest)}
              onText={(text) => void ingest({ text })}
              onCancel={() => setChoosing(false)}
            />
          )}
        </div>
      )}
    </>
  )
}

export function RequestScreen({ today = todayIso() }: { today?: string }) {
  const { id } = useParams<{ id: string }>()
  const { strings, profile } = useCompany()
  const { requests, documents, customers, assets, actions } = useAppData()
  const navigate = useNavigate()
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState(false)
  const [asked, setAsked] = useState(false)

  const request = requests.find((row) => row.id === id)
  const quotations = useMemo(() => quotationsOf(documents), [documents])

  /*
   * THE ONE QUESTION, derived rather than remembered.
   *
   * Nothing on the picture named anybody, so this enquiry cannot be quoted to
   * anyone — the single case where the app genuinely cannot carry on by
   * itself. Deriving it from the record rather than passing it along the
   * navigation means it survives a force-quit and asks again next time, which
   * is right: the enquiry is still unanswerable until somebody says who sent
   * it. Dismissing it leaves the field blank, which blocks nothing.
   */
  const askWho = useMemo<readonly NameOption[]>(() => {
    if (request === undefined || asked) return []
    if (request.customerId !== undefined || request.buyerName !== undefined) return []
    return likelyNames(request.pages.map((page) => page.text).join('\n'), customers)
  }, [request, customers, asked])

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

  /** Another page of THIS enquiry: the same automatic processing, appended. */
  const addPage = async (landed: Landed): Promise<void> => {
    setBusy(true)
    try {
      const fingerprint =
        landed.dataUrl === undefined ? null : await fingerprintOf(landed.dataUrl)
      const now = new Date().toISOString()
      const page = await pageOf(
        landed,
        (dataUrl) => actions.storeAsset('request_page', dataUrl),
        now,
        fingerprint ?? undefined,
      )
      if (page === null) {
        setAdding(false)
        return
      }
      const reading = readRfq(landed.text, profile)
      await actions.updateRequest(request.id, {
        pages: [...request.pages, page],
        changedAt: now,
        lineItems: [...request.lineItems, ...reading.lineItems],
        // A second page often carries what the first one cut off.
        ...(request.buyerReference === undefined && reading.buyerReference !== undefined
          ? { buyerReference: reading.buyerReference }
          : {}),
        ...(request.deadlineAt === undefined && reading.deadlineAt !== undefined
          ? { deadlineAt: reading.deadlineAt }
          : {}),
      })
      setAdding(false)
    } finally {
      setBusy(false)
    }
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

      {askWho.length > 0 && (
        <div className="px-4 pb-4">
          <WhoPrompt
            options={askWho}
            onChoose={(option) => {
              setAsked(true)
              void actions.updateRequest(request.id, {
                buyerName: option.name,
                changedAt: new Date().toISOString(),
                ...(option.customerId === undefined ? {} : { customerId: option.customerId }),
              })
            }}
            onSkip={() => setAsked(true)}
          />
        </div>
      )}

      {adding && (
        <div className="px-4 pb-4">
          <SourceChooser
            busy={busy}
            onImage={(dataUrl) => void wordsOn(dataUrl).then(addPage)}
            onText={(text) => void addPage({ text })}
            onCancel={() => setAdding(false)}
          />
        </div>
      )}
    </>
  )
}
