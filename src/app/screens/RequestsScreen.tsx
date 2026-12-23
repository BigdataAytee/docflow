/**
 * THE ENQUIRY INBOX, wired (the owner's decision of 22 Dec 2026).
 *
 * A DUMP BOX. The whole interaction is: add picture → saved. One tap picks it; everything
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
import { useLocation, useNavigate, useParams } from 'react-router-dom'

import { useCompany } from '../context'
import { useAppData } from '../store'
import { REQUESTS, documentPath, editDocumentPath, requestPath } from '../paths'
import { PageHeader } from '../../ui'
import { format } from '../../domain/locale/data/strings'
import { RequestList } from '../../features/requests/RequestList'
import { RequestDetail } from '../../features/requests/RequestDetail'
import { SourceChooser } from '../../features/requests/SourceChooser'
import { DuplicateReferencePrompt, WhoPrompt } from '../../features/requests/prompts'
import {
  customerNamed,
  likelyNames,
  matchCustomer,
  placeWords,
  planIngest,
  withPage,
  type Landed,
  type NameOption,
} from '../../features/requests/ingest'
import { readRfq } from '../../features/requests/rfq'
import { quotationFromRequest } from '../../domain/requests/convert'
import { fingerprintOf } from '../../domain/requests/fingerprint'
import { capturePorts } from '../../features/capture/ports'
import { duplicateVerdict } from '../../domain/requests/duplicates'
import { shrinkPageUrl, thumbOf } from '../../features/photos/resize'
import { onShared, sharedCount, takeOneShared } from '../../native/share-target'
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
    return {
      dataUrl,
      text: captured.text,
      partial: captured.partial,
      ...(captured.words === undefined
        ? {}
        : { words: placeWords(captured.text, captured.words) }),
    }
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
): Promise<RequestPage> {
  const kept = {
    // ALL of it, exactly as read. The fields are a convenience taken from
    // this; the search runs over this.
    text: landed.text,
    ...(landed.words === undefined ? {} : { words: landed.words }),
    addedAt: at,
    ...(fingerprint === undefined ? {} : { fingerprint }),
  }
  // Pasted words are a page too. Without one the text was read for its fields
  // and then dropped, so nothing else in it could ever be searched for.
  if (landed.dataUrl === undefined) return { id: `pg_${at}`, ...kept }
  const asset = await store(landed.dataUrl)
  // Made here, once, so the gallery never has to. A page that cannot be drawn
  // small is still a page: the list falls back to the full one.
  const thumb = await thumbOf(landed.dataUrl).catch(() => undefined)
  return {
    id: `pg_${asset.id}`,
    assetId: asset.id,
    ...(thumb === undefined ? {} : { thumb }),
    ...kept,
  }
}

/** The hash the duplicate check compares: the picture's bytes, or the pasted words. */
const printOf = async (landed: Landed): Promise<string | undefined> =>
  (await fingerprintOf(landed.dataUrl ?? encodeURIComponent(landed.text))) ?? undefined

/** What the inbox is holding mid-gesture, when it has to ask something. */
type Pending =
  | { readonly kind: 'none' }
  | { readonly kind: 'duplicate'; readonly request: RequestRecord; readonly landed: Landed; readonly fingerprint?: string | undefined; readonly reference: string; readonly customerId?: string | undefined }

export function RequestsScreen({ today = todayIso() }: { today?: string }) {
  const { strings, profile } = useCompany()
  const { requests, documents, customers, assets, loading, actions } = useAppData()
  const navigate = useNavigate()
  const [choosing, setChoosing] = useState(false)
  const [arrivals, setArrivals] = useState(0)
  const taking = useRef(false)
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState<Pending>({ kind: 'none' })
  const [note, setNote] = useState<string | null>(null)

  const quotations = useMemo(() => quotationsOf(documents), [documents])
  const nameOf = useCallback(
    (customerId: string | undefined): string | undefined =>
      customers.find((customer) => customer.id === customerId)?.name,
    [customers],
  )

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
      pages: [page],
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
    // Straight to the finished request. No step in between, by design — except
    // when several were shared at once: the rest are saved first, and the last
    // one is what opens.
    if (sharedCount() === 0) navigate(requestPath(created.id))
  }

  /** Everything between the picture landing and the record existing. */
  const ingest = async (landed: Landed): Promise<void> => {
    setBusy(true)
    try {
      const fingerprint = await printOf(landed)
      const plan = planIngest({
        landed,
        requests,
        customers,
        profile,
        fingerprint,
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
          fingerprint,
          reference: plan.reading.buyerReference ?? '',
          customerId: matchCustomer(plan.reading.buyerName, customers)?.id,
        })
        return
      }
      await create(landed, fingerprint, plan.customerId)
    } finally {
      setBusy(false)
    }
  }

  const ingestRef = useRef(ingest)
  ingestRef.current = ingest

  /*
   * A SCREENSHOT SHARED IN FROM ANOTHER APP — the main route on a phone.
   *
   * Taken when the inbox is READY for it: nothing else being read, and no
   * question open. One at a time and in order, each seeing the record the
   * last one made — two copies shared together used to be read side by side,
   * and both got in. (Records are always loaded by now: `App` draws no screen
   * before they are.)
   *
   * `arrivals` re-runs this for a share that lands while the screen is already
   * open, where navigating remounts nothing. The ref is there because state
   * set here is not visible to a second run of the same render's effect.
   */
  useEffect(() => onShared(() => setArrivals((count) => count + 1)), [])

  useEffect(() => {
    if (busy || taking.current || pending.kind !== 'none') return
    const next = takeOneShared()
    if (next === undefined) return
    taking.current = true
    setBusy(true)
    void shrinkPageUrl(next)
      // A picture that will not decode is still the picture. Keep it as it came.
      .catch(() => next)
      .then(wordsOn)
      .then((landed) => ingestRef.current(landed))
      .finally(() => {
        taking.current = false
        // Asked again rather than left: `ingest` has already put `busy` down,
        // so nothing else would come back for the next one.
        setBusy(false)
        setArrivals((count) => count + 1)
      })
  }, [busy, pending, arrivals])

  /** The owner's other answer to "you may already have this". */
  const appendTo = async (request: RequestRecord, landed: Landed, fingerprint?: string) => {
    const now = new Date().toISOString()
    const page = await pageOf(
      landed,
      (dataUrl) => actions.storeAsset('request_page', dataUrl),
      now,
      fingerprint,
    )
    await actions.updateRequest(
      request.id,
      withPage(request, page, readRfq(landed.text, profile), customers),
    )
    setPending({ kind: 'none' })
    setChoosing(false)
    navigate(requestPath(request.id))
  }

  return (
    <>
      {/* ABOVE the list. Under it, a refusal was said below forty rows. */}
      {note !== null && (
        <p role="alert" className="px-4 pt-4 text-sm text-status-bad">
          {note}
        </p>
      )}

      <RequestList
        requests={loading ? null : requests}
        quotations={quotations}
        nameOf={nameOf}
        imageOf={(assetId) => assets.find((asset) => asset.id === assetId)?.dataUrl}
        today={today}
        onOpen={(request, find) =>
          navigate(requestPath(request.id), find === '' ? {} : { state: { find } })
        }
        onAdd={() => {
          setNote(null)
          setChoosing(true)
        }}
      />

      {pending.kind === 'duplicate' ? (
        <DuplicateReferencePrompt
          request={pending.request}
          reference={pending.reference}
          onAddToThat={() => void appendTo(pending.request, pending.landed, pending.fingerprint)}
          onKeepSeparate={() => {
            // Two orders can genuinely quote the same tender. Keeping it
            // separate is a real answer, not a way out of the question.
            void create(pending.landed, pending.fingerprint, pending.customerId)
          }}
        />
      ) : (
        choosing && (
          <SourceChooser
            busy={busy}
            onImage={(dataUrl) => {
              setBusy(true)
              return wordsOn(dataUrl).then(ingest)
            }}
            onText={(text) => ingest({ text })}
            onCancel={() => setChoosing(false)}
          />
        )
      )}
    </>
  )
}

export function RequestScreen({ today = todayIso() }: { today?: string }) {
  const { id } = useParams<{ id: string }>()
  // What somebody searched for to get here, so the pages can point at it.
  const find = (useLocation().state as { find?: string } | null)?.find ?? ''
  const { strings, profile } = useCompany()
  const { company, requests, documents, customers, assets, actions } = useAppData()
  const navigate = useNavigate()
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState(false)
  const [refused, setRefused] = useState<string | null>(null)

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
   * it. Leaving it blank IS an answer and is written down as one — an empty
   * name rather than none — so the question is asked once and not at every
   * visit.
   */
  const askWho = useMemo<readonly NameOption[]>(() => {
    if (request === undefined) return []
    if (request.customerId !== undefined || request.buyerName !== undefined) return []
    return likelyNames(request.pages.map((page) => page.text).join('\n'), customers)
  }, [request, customers])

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
    if (company === null) return
    // A contact saved since this came in is theirs by name (exactly, here:
    // nobody is guessed at on the way to something that will be sent).
    const known = request.customerId ?? customerNamed(request.buyerName, customers)?.id
    const answerable = known === undefined ? request : { ...request, customerId: known }
    const built = quotationFromRequest(answerable, {
      currency: company.currency,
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
        // What every other new document starts with.
        ...(company.defaultSignatureAssetId
          ? { signatureAssetId: company.defaultSignatureAssetId }
          : {}),
      },
      /*
       * Derived, not generated: asking twice for the same request's answer
       * must not make two documents (§M). It names the answer it REPLACES
       * too: with the request alone, quoting again after a cancellation
       * handed back the cancelled quotation.
       *
       * "answer" rather than the type's name, because a key is machinery and
       * the lint rule is right not to make an exception for machinery that
       * happens to be invisible — the next literal in that shape would be a
       * printed one.
       */
      `request.answer:${request.id}:${request.quotationId ?? 'first'}`,
    )
    await actions.updateRequest(request.id, {
      quotationId: quotation.id,
      changedAt: new Date().toISOString(),
    })
    navigate(editDocumentPath(quotation.id), {
      state: {
        created: true,
        // The builder's own way of offering somebody new: the picker opens
        // holding the name, and one tap adds them.
        ...(built.offerCustomer === undefined ? {} : { heardCustomerName: built.offerCustomer }),
      },
    })
  }

  /** Another page of THIS enquiry: the same automatic processing, appended. */
  const addPage = async (landed: Landed): Promise<void> => {
    setBusy(true)
    setRefused(null)
    try {
      const fingerprint = await printOf(landed)
      // This button is exactly where the same screenshot gets added twice.
      const verdict = duplicateVerdict({ fingerprint }, requests)
      if (verdict.kind === 'same_image') {
        setRefused(format(strings.requests.sameImage, { number: verdict.request.number }))
        return
      }
      const page = await pageOf(
        landed,
        (dataUrl) => actions.storeAsset('request_page', dataUrl),
        new Date().toISOString(),
        fingerprint,
      )
      await actions.updateRequest(
        request.id,
        withPage(request, page, readRfq(landed.text, profile), customers),
      )
      setAdding(false)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <RequestDetail
        request={request}
        find={find}
        quotations={quotations}
        referenceOf={(quotationId) =>
          documents.find((document) => document.id === quotationId)?.issuedReference ?? undefined
        }
        imageOf={(assetId) => assets.find((asset) => asset.id === assetId)?.dataUrl}
        customerName={customers.find((customer) => customer.id === request.customerId)?.name}
        today={today}
        onPatch={(patch) =>
          void actions.updateRequest(
            request.id,
            // Correcting who asked moves the contact with it, or the screen
            // would go on showing the one it matched first.
            'buyerName' in patch
              ? { ...patch, customerId: customerNamed(patch.buyerName, customers)?.id }
              : patch,
          )
        }
        onDone={() => navigate(REQUESTS)}
        onCreateQuotation={() => void createQuotation()}
        onOpenQuotation={(quotationId) => navigate(documentPath(quotationId))}
        onAddPage={() => {
          setRefused(null)
          setAdding(true)
        }}
        onDelete={() => {
          void actions.removeRequest(request.id).then(() => navigate(REQUESTS))
        }}
      />

      {askWho.length > 0 && !adding && (
        <WhoPrompt
          options={askWho}
          onChoose={(option) => {
            void actions.updateRequest(request.id, {
              buyerName: option.name,
              changedAt: new Date().toISOString(),
              // A line off the picture can be a contact's own name.
              customerId: option.customerId ?? customerNamed(option.name, customers)?.id,
            })
          }}
          onSkip={() => void actions.updateRequest(request.id, { buyerName: '' })}
        />
      )}

      {adding && (
        <SourceChooser
          adding
          busy={busy}
          refused={refused}
          onImage={(dataUrl) => {
            setBusy(true)
            return wordsOn(dataUrl).then(addPage)
          }}
          onText={(text) => addPage({ text })}
          onCancel={() => setAdding(false)}
        />
      )}
    </>
  )
}
