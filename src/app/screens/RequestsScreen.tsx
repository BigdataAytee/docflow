/**
 * THE ENQUIRY INBOX, wired (the owner's decision of 22 Dec 2026).
 *
 * A DUMP BOX. The whole interaction is: add picture → saved. What is dropped
 * goes to the intake (`app/intake`), which writes the request at once and
 * reads it afterwards, behind whatever screen is open; these two only show
 * what is there. Nothing here waits for a reader, and nothing is a form.
 *
 * What the app may ask is exactly two things, both one tap and both on the
 * request itself: a repeated buyer reference, and — only when nothing named
 * anybody — who the enquiry is from. Everything else it could not work out
 * stays blank.
 */

import { ChainCard } from '../../features/documents/ChainCard'
import { useCallback, useMemo, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'

import { NotHere } from '../Unavailable'
import { useCompany } from '../context'
import { useAppData } from '../store'
import { useIntake } from '../intake/Intake'
import { useAssistant } from '../assistant/connect'
import { usePictures } from '../intake/pictures'
import { useTyping } from '../intake/useTyping'
import { ASSISTANT, REQUESTS, documentPath, editDocumentPath, requestPath } from '../paths'
import { agreed, declined, maySay, offeredOn } from '../../features/requests/details'
import { PageHeader } from '../../ui'
import { format } from '../../domain/locale/data/strings'
import { RequestList } from '../../features/requests/RequestList'
import { RequestDetail } from '../../features/requests/RequestDetail'
import { SourceChooser } from '../../features/requests/SourceChooser'
import { DuplicateReferencePrompt, WhoPrompt } from '../../features/requests/prompts'
import { customerNamed, likelyNames, type NameOption } from '../../features/requests/ingest'
import { quotationFromRequest } from '../../domain/requests/convert'
import { readingOf, reliedOn, type RequestRecord } from '../../domain/requests/types'
import { blobOf } from '../../features/photos/resize'
import { useDropped } from '../../features/requests/useDropped'
import { saveFile } from '../../share/save'
import { queueFiles } from '../../web/share-target'
import type { DocumentRecord } from '../../data/repositories'
import { todayIso } from '../../domain/dates/calendar'

/** The quotations a request can be answered by — the only documents it reads. */
const quotationsOf = (documents: readonly DocumentRecord[]): readonly DocumentRecord[] =>
  documents.filter((document) => document.type === 'quotation')

/** Over everything while a file is held above the page. */
function DropHere() {
  const { strings } = useCompany()
  return (
    <div className="scrim pointer-events-none fixed inset-0 z-50 flex items-center justify-center p-8">
      <p className="rounded-2xl border-2 border-dashed border-brand bg-surface px-8 py-10 text-lg font-semibold">
        {strings.requests.dropHere}
      </p>
    </div>
  )
}

export function RequestsScreen({ today = todayIso() }: { today?: string }) {
  const { strings } = useCompany()
  const { requests, documents, customers, loading, missing } = useAppData()
  const { note, clearNote, repeated, takeText } = useIntake()
  const navigate = useNavigate()
  const [choosing, setChoosing] = useState(false)
  const imageOf = usePictures()
  // To the queue every other way in uses, which goes to what it makes.
  const over = useDropped(queueFiles)

  const quotations = useMemo(() => quotationsOf(documents), [documents])
  const nameOf = useCallback(
    (customerId: string | undefined): string | undefined =>
      customers.find((customer) => customer.id === customerId)?.name,
    [customers],
  )
  const open = useCallback(
    (request: RequestRecord, find: string) =>
      navigate(requestPath(request.id), find === '' ? {} : { state: { find } }),
    [navigate],
  )

  return (
    <>
      {/* ABOVE the list. Under it, a refusal was said below forty rows. */}
      {note !== null && (
        <p role="alert" className="px-4 pt-4 text-sm text-status-bad">
          {note.text}
        </p>
      )}
      {/* Said here, asked there: a question over the list would interrupt whoever is in it. */}
      {[...repeated].map(([id, { requestId, reference }]) => {
        const later = requests.find((request) => request.id === id)
        const first = requests.find((request) => request.id === requestId)
        return later === undefined || first === undefined ? null : (
          <button
            key={id}
            type="button"
            onClick={() => open(later, '')}
            className="raised tap-scale mx-4 mt-4 block min-h-tap rounded-xl bg-surface p-3 text-start text-sm"
          >
            <span className="block font-semibold">{later.number}</span>
            {format(strings.requests.sameReference, { number: first.number, reference })}
          </button>
        )
      })}
      {over && <DropHere />}

      <RequestList
        requests={loading ? null : requests}
        quotations={missing.includes('documents') ? null : quotations}
        nameOf={nameOf}
        imageOf={imageOf}
        today={today}
        onOpen={open}
        onAdd={() => {
          clearNote()
          setChoosing(true)
        }}
      />

      {choosing && (
        <SourceChooser
          onFiles={(files) => {
            setChoosing(false)
            queueFiles(files)
          }}
          onText={(text) => {
            setChoosing(false)
            void takeText(text).then(([made]) => made !== undefined && navigate(requestPath(made.id)))
          }}
          onCancel={() => setChoosing(false)}
        />
      )}
    </>
  )
}

export function RequestScreen({ today = todayIso() }: { today?: string }) {
  const { id } = useParams<{ id: string }>()
  // What somebody searched for to get here, so the pages can point at it.
  const find = (useLocation().state as { find?: string } | null)?.find ?? ''
  const { repositories, strings } = useCompany()
  const { company, requests, documents, customers, actions, missing } = useAppData()
  const intake = useIntake()
  const assistant = useAssistant()
  const navigate = useNavigate()
  const [adding, setAdding] = useState(false)
  const imageOf = usePictures()
  const typing = useTyping()
  // Dropped while looking at an enquiry: more of that enquiry.
  const over = useDropped((files) => void intake.take(files, id))

  const request = requests.find((row) => row.id === id)
  const quotations = useMemo(() => quotationsOf(documents), [documents])

  /*
   * THE ONE QUESTION, derived rather than remembered.
   *
   * Nothing on the picture named anybody, so this enquiry cannot be quoted to
   * anyone — the single case where the app genuinely cannot carry on by
   * itself. Deriving it from the record means it survives a force-quit and
   * asks again next time, which is right: the enquiry is still unanswerable
   * until somebody says who sent it. Leaving it blank IS an answer and is
   * written down as one — an empty name rather than none — so the question is
   * asked once and not at every visit.
   *
   * Not before every page has been read: the next one may well say.
   */
  const askWho = useMemo<readonly NameOption[]>(() => {
    if (request === undefined) return []
    if (request.customerId !== undefined || request.buyerName !== undefined) return []
    // Nor while its details are being read, wait to be agreed to, or may yet be read:
    // the page is already saying something, and what is left would be a guess.
    if (request.pages.some(({ details }) => details !== undefined && maySay(details))) return []
    // Nor over a page asking to have its words typed in: that may well say.
    if (request.pages.some((page) => ['waiting', 'poor', 'blank'].includes(readingOf(page)))) return []
    return likelyNames(request.pages.map(reliedOn).join('\n'), customers)
  }, [request, customers])

  if (request === undefined) {
    return (
      <div className="px-4 py-10">
        <NotHere>
          <PageHeader title={strings.nav.notFound} subtitle={strings.nav.notFoundBody} />
        </NotHere>
      </div>
    )
  }

  const twin = intake.repeated.get(request.id)
  const first = requests.find((held) => held.id === twin?.requestId)
  // The reading ends when it ends, and a sheet must not come up under a word.
  const quiet = !adding && !typing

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
    // The button says so: what was offered is agreed to on the way.
    const settled = offeredOn(request) === null ? request : ((await actions.updateRequest(request.id, (stored) => agreed(stored, customers))) ?? request)
    const known = settled.customerId ?? customerNamed(settled.buyerName, customers)?.id
    const answerable = known === undefined ? settled : { ...settled, customerId: known }
    const built = quotationFromRequest(answerable, {
      currency: company.currency,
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

  return (
    <>
      {over && <DropHere />}
      {intake.note !== null && intake.note.requestId === request.id && (
        <p role="alert" className="px-4 pt-4 text-sm font-medium">
          {intake.note.text}
        </p>
      )}
      <RequestDetail
        request={request}
        find={find}
        quotations={missing.includes('documents') ? null : quotations}
        referenceOf={(quotationId) =>
          documents.find((document) => document.id === quotationId)?.issuedReference ?? undefined
        }
        imageOf={imageOf}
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
        // It takes the business, the numbers in use and the names in the book.
        {...(['company', 'documents', 'customers'].some((part) => missing.some((one) => one === part)) ? {} : { onCreateQuotation: () => void createQuotation() })}
        {...(assistant.usable ? { onAsk: () => navigate(ASSISTANT, { state: { request: request.id } }) } : {})}
        onOpenQuotation={(quotationId) => navigate(documentPath(quotationId))}
        onAddPage={() => {
          intake.clearNote()
          setAdding(true)
        }}
        onReadAgain={(page) => intake.readAgain(request.id, page)}
        onAgree={() => void intake.agree(request.id)}
        onCall={(name) => void intake.call(request.id, name)}
        onDecline={() => void actions.updateRequest(request.id, declined)}
        onAskAgain={(pages) => intake.askAgain(request.id, pages)}
        onTypeIn={(page, text) => void intake.typeIn(request.id, page.id, text)}
        onOpenFile={(file) => {
          if (file.assetId === undefined) return
          void repositories.assets.get(file.assetId).then(async (asset) => {
            if (asset === null) return
            const bytes = new Uint8Array(await blobOf(asset.dataUrl).arrayBuffer())
            await saveFile({ name: file.name === '' ? request.number : file.name, mimeType: file.type, bytes })
          })
        }}
        onDelete={() => {
          void actions.removeRequest(request.id).then(() => navigate(REQUESTS))
        }}
        related={<ChainCard of={request} />}
      />

      {quiet && twin !== undefined && first !== undefined ? (
        <DuplicateReferencePrompt
          request={first}
          reference={twin.reference}
          onAddToThat={() => {
            navigate(requestPath(first.id), { replace: true })
            void intake.answer(request.id, 'add')
          }}
          onKeepSeparate={() => void intake.answer(request.id, 'separate')}
        />
      ) : (
        quiet &&
        askWho.length > 0 && (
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
        )
      )}

      {adding && (
        <SourceChooser
          adding
          onFiles={(files) => {
            setAdding(false)
            void intake.take(files, request.id)
          }}
          onText={(text) => {
            setAdding(false)
            void intake.takeText(text, request.id)
          }}
          onCancel={() => setAdding(false)}
        />
      )}
    </>
  )
}
