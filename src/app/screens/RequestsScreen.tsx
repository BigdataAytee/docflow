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
import { ASSISTANT, ORDERS, REQUESTS, documentPath, onOrders, requestPath } from '../paths'
import { declined, maySay } from '../../features/requests/details'
import { PageHeader } from '../../ui'
import { format } from '../../domain/locale/data/strings'
import { finished, isOrder, pinned, together } from '../../domain/requests/order'
import { titleOf } from '../../domain/requests/title'
import { OrderLink, OrdersOf } from '../../features/requests/OrderLink'
import { useOrderLinks } from '../useOrderLinks'
import { type RequestTab, RequestList } from '../../features/requests/RequestList'
import { RequestDetail } from '../../features/requests/RequestDetail'
import { SourceChooser } from '../../features/requests/SourceChooser'
import { DuplicateReferencePrompt, WhoPrompt } from '../../features/requests/prompts'
import { customerNamed, likelyNames, type NameOption } from '../../features/requests/ingest'
import { readingOf, reliedOn, type RequestRecord } from '../../domain/requests/types'
import { useDropped } from '../../features/requests/useDropped'
import { saveFile } from '../../share/save'
import { queueFiles } from '../../web/share-target'
import type { DocumentRecord } from '../../data/repositories'
import { useQuote } from './useQuote'
import { useJobs } from '../useJobs'
import { OrderWork } from '../OrderWork'
import { PricesFor, canPrice } from '../PricesFor'
import { missingFrom } from '../../features/jobs/words'
import { todayIso } from '../../domain/dates/calendar'

/** The quotations a request can be answered by — the only documents it reads. */
const quotationsOf = (documents: readonly DocumentRecord[]): readonly DocumentRecord[] =>
  documents.filter((document) => document.type === 'quotation')

/** Until its words are in, nothing has been looked for. */
const beingRead = (record: RequestRecord): boolean => record.pages.some((page) => page.reading === 'waiting' || page.details?.state === 'waiting')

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
  const { strings, profile } = useCompany()
  const { requests, orders, documents, customers, loading, missing } = useAppData()
  const { matches, ordersOf } = useOrderLinks()
  const { work } = useJobs()
  const tab: RequestTab = onOrders(useLocation()) ? 'orders' : 'requests'
  const { note, clearNote, repeated, takeText } = useIntake()
  const navigate = useNavigate()
  const [choosing, setChoosing] = useState(false)
  const quote = useQuote(today)
  // The same ones every time, or every picture is drawn again with each letter searched for.
  const onQuote = useMemo(() => (quote === undefined ? undefined : (request: RequestRecord) => void quote(request, false)), [quote])
  const openQuotation = useCallback((id: string) => navigate(documentPath(id)), [navigate])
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

  const linkOf = useCallback(
    (record: RequestRecord): { label: string; good: boolean; who?: string | undefined; todo?: string | undefined } | undefined => {
      if (tab === 'requests') return ordersOf.has(record.id) ? { label: strings.requests.orderReceived, good: true } : undefined
      const match = matches.get(record.id)
      const of = requests.find(({ id }) => id === match?.of)
      if (of !== undefined) return { label: format(strings.requests.orderFor, { number: titleOf(of) }), good: true, who: nameOf(of.customerId) || of.buyerName, todo: missingFrom(work?.get(record.id), strings, profile) }
      if (match === undefined || match.said || beingRead(record) || missing.includes('documents')) return undefined
      return { label: match.likely.length > 0 ? strings.requests.orderWhich : strings.requests.orderNoRequest, good: false, todo: missingFrom(work?.get(record.id), strings, profile) }
    },
    [tab, ordersOf, matches, requests, strings, missing, nameOf, work, profile],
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
        const all = together({ requests, orders })
        const later = all.find((request) => request.id === id)
        const first = all.find((request) => request.id === requestId)
        return later === undefined || first === undefined ? null : (
          <button
            key={id}
            type="button"
            onClick={() => open(later, '')}
            className="raised tap-scale mx-4 mt-4 block min-h-tap rounded-xl bg-surface p-3 text-start text-sm"
          >
            <span className="block font-semibold">{isOrder(later) ? titleOf(later) : later.number}</span>
            {format(strings.requests.sameReference, { number: isOrder(first) ? titleOf(first) : first.number, reference })}
          </button>
        )
      })}
      {over && <DropHere />}

      <RequestList
        key={tab}
        tab={tab}
        onTab={(next) => navigate(next === 'orders' ? ORDERS : REQUESTS, { replace: true })}
        linkOf={linkOf}
        requests={loading ? null : tab === 'orders' ? orders : requests}
        quotations={tab === 'orders' || missing.includes('documents') ? null : quotations}
        nameOf={nameOf}
        imageOf={imageOf}
        today={today}
        onOpen={open}
        {...(onQuote === undefined ? {} : { onQuote })}
        onOpenQuotation={openQuotation}
        onAdd={() => {
          clearNote()
          setChoosing(true)
        }}
      />

      {choosing && (
        <SourceChooser
          order={tab === 'orders'}
          onFiles={(files) => {
            setChoosing(false)
            queueFiles(files)
          }}
          onText={(text) => {
            setChoosing(false)
            void takeText(text, undefined, tab === 'orders' ? 'order' : undefined).then(([made]) => made !== undefined && navigate(requestPath(made.id)))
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
  const { company, requests, orders, documents, customers, actions, missing } = useAppData()
  const { matches, ordersOf } = useOrderLinks()
  const { work } = useJobs()
  const intake = useIntake()
  const quote = useQuote(today)
  const assistant = useAssistant()
  const navigate = useNavigate()
  const [adding, setAdding] = useState(false)
  /** The item being looked up elsewhere. */
  const [pricing, setPricing] = useState<number | null>(null)
  const imageOf = usePictures()
  const typing = useTyping()
  // Dropped while looking at an enquiry: more of that enquiry.
  const over = useDropped((files) => void intake.take(files, id))

  const request = requests.find((row) => row.id === id) ?? orders.find((row) => row.id === id)
  const order = request !== undefined && isOrder(request)
  const nameOf = useCallback((customerId: string | undefined) => customers.find((customer) => customer.id === customerId)?.name, [customers])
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
    // An order is matched to its request, which says who it is from.
    if (request === undefined || order) return []
    if (request.customerId !== undefined || request.buyerName !== undefined) return []
    // Nor while its details are being read, wait to be agreed to, or may yet be read:
    // the page is already saying something, and what is left would be a guess.
    if (request.pages.some(({ details }) => details !== undefined && maySay(details))) return []
    // Nor over a page asking to have its words typed in: that may well say.
    if (request.pages.some((page) => ['waiting', 'poor', 'blank'].includes(readingOf(page)))) return []
    return likelyNames(request.pages.map(reliedOn).join('\n'), customers)
  }, [request, order, customers])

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
  const first = together({ requests, orders }).find((held) => held.id === twin?.requestId)
  const list = order ? ORDERS : REQUESTS
  const match = matches.get(request.id)
  const of = requests.find((held) => held.id === match?.of)
  // The reading ends when it ends, and a sheet must not come up under a word.
  const quiet = !adding && !typing && pricing === null
  const pricable = !order && company !== null && !missing.includes('documents') && canPrice(request, documents)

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
        quotations={order || missing.includes('documents') ? null : quotations}
        referenceOf={(quotationId) =>
          documents.find((document) => document.id === quotationId)?.issuedReference ?? undefined
        }
        imageOf={imageOf}
        customerName={nameOf(request.customerId) ?? (order && !request.buyerName ? nameOf(of?.customerId) || of?.buyerName : undefined)}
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
        onDone={() => navigate(list)}
        {...(quote === undefined || order ? {} : { onCreateQuotation: () => void quote(request, true) })}
        {...(assistant.usable && !order ? { onAsk: () => navigate(ASSISTANT, { state: { request: request.id } }) } : {})}
        onOpenQuotation={(quotationId) => navigate(documentPath(quotationId))}
        onAddPage={() => {
          intake.clearNote()
          setAdding(true)
        }}
        {...(pricable ? { onFindPrices: setPricing } : {})}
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
            const { fileBytes } = await import('../../features/requests/files/small')
            const bytes = await fileBytes(asset.dataUrl, file)
            await saveFile({ name: file.name === '' ? titleOf(request) : file.name, mimeType: file.type, bytes })
          })
        }}
        onDelete={() => {
          void actions.removeRequest(request.id).then(() => navigate(list))
        }}
        {...(request.pages.length === 0 || request.quotationId !== undefined || ordersOf.has(request.id)
          ? {}
          : { onTurn: () => void intake.turn(request.id, order ? 'request' : 'order') })}
        linked={
          !order ? (
            <OrdersOf orders={ordersOf.get(request.id) ?? []} onOpen={(each) => navigate(requestPath(each.id))} />
          ) : of === undefined && missing.includes('documents') ? null : (
            <>
            <OrderLink
              match={of === undefined && beingRead(request) ? undefined : match}
              requests={requests}
              nameOf={nameOf}
              onOpen={(each) => navigate(requestPath(each.id))}
              onSay={(requestId) => void actions.updateRequest(request.id, (stored) => ({ ...pinned(stored, requestId), changedAt: new Date().toISOString() }))}
            />
            {!beingRead(request) && work?.has(request.id) === true && (
              <OrderWork work={work.get(request.id)!} today={today} onFinished={(done) => void actions.updateRequest(request.id, (stored) => ({ ...finished(stored, done), changedAt: new Date().toISOString() }))} />
            )}
            </>
          )
        }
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

      {pricable && company !== null && pricing !== null && (
        <PricesFor request={request} index={pricing} home={company.currency} today={today} onGo={setPricing} onClose={() => setPricing(null)} />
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
