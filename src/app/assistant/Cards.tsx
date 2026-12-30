/** The cards in the conversation, and the button on each that makes it real. */
import { type ReactNode, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { todayIso } from '../../domain/dates/calendar'
import { format } from '../../domain/locale/data/strings'
import { displayLabels, pluralLabel } from '../../domain/locale/profile'
import type { Card } from '../../features/assistant/cards'
import { PricesCard } from '../../features/assistant/PricesCard'
import { DocumentCardView } from '../../features/assistant/DocumentCardView'
import { formatMoney } from '../../features/customers/formatMoney'
import { LivePreview } from '../../features/documents/LivePreview'
import { shownReference } from '../../features/documents/draftReference'
import type { DocumentRecord } from '../../data/repositories'
import { shareEventFor } from '../../share/events'
import { DownloadNote, useDownload } from '../../share/Download'
import { ShareSheet } from '../../share/ShareSheet'
import { shareTextFor } from '../../share/text'
import { createWebSharePort } from '../../share/web'
import { useCompany } from '../context'
import { totalOf } from '../derive'
import { deviceId } from '../device'
import { pageOf } from '../page'
import { customerPath, documentPath, editDocumentPath, requestPath } from '../paths'
import { useAppData } from '../store'
import { draftName } from './bench'
import type { Chat, Entry } from './chat'
import { PagesCard } from './PagesCard'
import type { Saved } from './save'
import { titleOf } from '../../domain/requests/title'

const MAIN = 'raised tap-scale min-h-tap rounded-full bg-gradient-to-b from-brand-light to-brand px-5 text-sm font-semibold text-white disabled:opacity-60'
const OTHER = 'raised tap-scale min-h-tap rounded-full bg-surface px-5 text-sm font-semibold'
const FIELD = 'recessed mt-1 w-full rounded-xl px-3 py-2 text-sm font-normal'

export function pathOf(saved: Saved, documents: readonly DocumentRecord[]): string {
  if (saved.kind === 'customer') return customerPath(saved.id)
  if (saved.kind === 'request') return requestPath(saved.id)
  // A draft opens where it is worked on, unless it has moved on since.
  return documents.find(({ id }) => id === saved.id)?.status === 'draft' ? editDocumentPath(saved.id) : documentPath(saved.id)
}

/** A file of a document that is kept, the same one its own page gives. */
function DownloadPdf({ chat, document }: { chat: Chat; document: DocumentRecord }) {
  const { strings } = useCompany()
  const download = useDownload()
  return (
    <>
      <button type="button" onClick={() => download.start(() => chat.pdf(document.id))} className={OTHER}>
        {strings.share.download}
      </button>
      <DownloadNote state={download.state} />
    </>
  )
}

/** The app's own share sheet, over the PDF the conversation already made. */
function SharePdf({ chat, document, words, label }: { chat: Chat; document: DocumentRecord; words?: { title: string; body: string }; label: string }) {
  const { strings, profile } = useCompany()
  const { company, customers, actions } = useAppData()
  const [open, setOpen] = useState(false)
  const customer = customers.find(({ id }) => id === document.customerId)
  const text =
    words ??
    shareTextFor({
      document: {
        type: document.type,
        reference: document.issuedReference,
        frozenLabels: document.frozenLabels,
        ...(customer === undefined ? {} : { customerName: customer.name }),
        ...(document.type === 'invoice' && document.status !== 'draft' ? { total: totalOf(document) } : {}),
      },
      businessName: company?.name ?? '',
      profile,
      strings: strings.share,
      formatAmount: (amount) => formatMoney(amount),
      fill: format,
    })
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={OTHER}>
        {label}
      </button>
      {open && (
        <ShareSheet
          port={createWebSharePort()}
          text={text}
          makeFile={() => chat.pdf(document.id)}
          onClose={() => setOpen(false)}
          onResult={(result) => {
            const event = shareEventFor({ id: `pending:${document.id}`, companyId: document.companyId, documentId: document.id, at: new Date().toISOString(), result, deviceId: deviceId() })
            if (event === null) return
            const { id: _id, companyId: _company, ...rest } = event
            void actions.recordShare(rest)
          }}
        />
      )}
    </>
  )
}

/** A saved document as it prints: the very page its own screen shows. */
function SavedPage({ record }: { record: DocumentRecord }) {
  const { strings, profile } = useCompany()
  const { document, design, composeOptions } = pageOf(useAppData(), record, { profile, strings, today: todayIso() })
  return <LivePreview document={document} templateId={design.templateId} composeOptions={composeOptions} brandColour={design.brandColour} />
}

/** The email it wrote, to be changed and sent by hand. */
function Email({ chat, card, document }: { chat: Chat; card: Extract<Card, { kind: 'email' }>; document: DocumentRecord }) {
  const { strings } = useCompany()
  const { customers } = useAppData()
  const navigate = useNavigate()
  const s = strings.assistant
  const [subject, setSubject] = useState(card.subject)
  const [body, setBody] = useState(card.body)
  const to = customers.find(({ id }) => id === document.customerId)?.email ?? ''
  const files = createWebSharePort().capability().files
  return (
    <>
      <label className="block text-xs font-medium">
        {s.subject}
        <input value={subject} onChange={(event) => setSubject(event.target.value)} className={FIELD} />
      </label>
      <label className="mt-3 block text-xs font-medium">
        {s.message}
        <textarea value={body} rows={8} onChange={(event) => setBody(event.target.value)} className={FIELD} />
      </label>
      {document.status === 'draft' ? (
        <>
          <p className="mt-3 text-[13px]">{s.emailDraft}</p>
          <button type="button" onClick={() => navigate(editDocumentPath(document.id))} className={`${MAIN} mt-2`}>
            {s.openToIssue}
          </button>
        </>
      ) : (
        <>
          {!files && <p className="mt-3 text-[13px]">{s.emailAttach}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            <SharePdf chat={chat} document={document} words={{ title: subject, body }} label={files ? s.emailShare : s.pdfShare} />
            <DownloadPdf chat={chat} document={document} />
            <a href={`mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`} className={`${OTHER} inline-flex items-center`}>
              {s.emailOpen}
            </a>
          </div>
        </>
      )}
    </>
  )
}

export function CardEntry({ chat, card, entry, busy, onChange }: { chat: Chat; card: Card; busy: boolean; entry: Extract<Entry, { kind: 'card' }>; onChange: () => void }) {
  const { strings, profile, companyId } = useCompany()
  const data = useAppData()
  const { documents, requests, customers, company } = data
  const navigate = useNavigate()
  const s = strings.assistant
  const { state, saved, there } = entry
  const live = state === 'shown' || state === 'saving'

  const nameOf = (document: DocumentRecord): string => {
    if (document.status === 'draft') return `${displayLabels(profile, document.type, null).printedTitle} · ${draftName(document, customers)}`
    const { text } = shownReference({ documents, prefixes: company?.numberingPrefixes, profile, deviceId: deviceId() }, document)
    return `${displayLabels(profile, document.type, document.frozenLabels).printedTitle} ${text}`
  }
  const documentId = card.kind === 'document' ? (saved?.id ?? card.changes?.id) : 'documentId' in card ? card.documentId : undefined
  const document = documents.find(({ id }) => id === documentId)
  const requestNumber = card.kind === 'link' ? (requests.filter(({ id }) => id === card.requestId).map(titleOf)[0] ?? '') : ''

  let body: ReactNode = null
  let yes = s.create
  switch (card.kind) {
    case 'document':
      if (card.changes !== undefined) yes = s.save
      break
    case 'link':
      body = document === undefined ? <p className="text-sm">{s.gone}</p> : <p className="text-sm font-medium">{format(s.link, { document: nameOf(document), request: requestNumber })}</p>
      yes = s.attachIt
      break
    case 'pdf':
      body = document === undefined ? <p className="text-sm">{s.gone}</p> : (
        <>
          <p className="text-sm font-semibold">{nameOf(document)}</p>
          <button type="button" aria-label={`${s.open}: ${nameOf(document)}`} onClick={() => navigate(pathOf({ kind: 'document', id: document.id, name: '' }, documents))} className="mt-2 block w-full overflow-hidden rounded-xl border border-edge/10 text-start">
            <SavedPage record={document} />
          </button>
          <div className="mt-3 flex flex-wrap gap-2">
            <SharePdf chat={chat} document={document} label={s.pdfShare} />
            <DownloadPdf chat={chat} document={document} />
            <button type="button" onClick={() => navigate(pathOf({ kind: 'document', id: document.id, name: '' }, documents))} className={OTHER}>
              {s.open}
            </button>
          </div>
        </>
      )
      break
    case 'pages':
      body = <PagesCard requestId={card.requestId} table={card.table === true} />
      break
    case 'prices':
      body = <PricesCard parts={card.parts} home={card.home} busy={busy} onUse={(said) => void chat.send(said)} />
      break
    case 'email':
      body = document === undefined ? <p className="text-sm">{s.gone}</p> : <Email chat={chat} card={card} document={document} />
      break
    case 'screen': {
      const type = ({ quotations: 'quotation', invoices: 'invoice', receipts: 'receipt', waybills: 'waybill' } as const)[card.screen]
      return (
        <button type="button" onClick={() => navigate(card.path)} className={OTHER}>
          {type === undefined ? (s.screens[card.screen] ?? s.goTo) : pluralLabel(profile, type)}
        </button>
      )
    }
  }
  const asks = card.kind === 'document' || card.kind === 'link'
  const done = (): string => {
    if (saved === undefined) return ''
    if (card.kind === 'document') return format(card.changes === undefined ? s.created : s.changed, { type: displayLabels(profile, card.type, null).printedTitle })
    if (card.kind === 'link') return format(s.linked, { document: document === undefined ? '' : nameOf(document), request: requestNumber })
    return format(s.requestKept, { number: saved.name })
  }

  const foot = (
    <>
      {asks && live && there !== undefined && (
        <div role="alert" className="mt-4">
          <p className="text-sm font-semibold">{format(s.already.document, { document: there.name })}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" onClick={() => navigate(pathOf(there, documents))} className={MAIN}>
              {s.open}
            </button>
            <button type="button" onClick={() => void chat.confirm(card.id, true)} className={OTHER}>
              {s.already.another}
            </button>
          </div>
        </div>
      )}
      {asks && live && there === undefined && (
        <>
        {card.kind === 'document' && <p className="mt-3 text-[13px] font-medium">{format(s.notYet, { button: yes })}</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" disabled={state === 'saving'} onClick={() => void chat.confirm(card.id)} className={MAIN}>
            {state === 'saving' ? s.saving : yes}
          </button>
          {card.kind === 'document' && state === 'shown' && (
            <button type="button" onClick={onChange} className={OTHER}>
              {s.change}
            </button>
          )}
        </div>
        </>
      )}
      {entry.problem !== undefined && (
        <p role="alert" className="mt-3 text-[13px] font-medium text-status-bad">
          {entry.problem}
        </p>
      )}
      {state === 'saved' && saved !== undefined && (
        <div role="status" className="mt-4">
          <p className="text-sm font-semibold">{done()}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" onClick={() => navigate(pathOf(saved, documents))} className={OTHER}>
              {s.open}
            </button>
            {card.kind === 'document' && document !== undefined && (
              <>
                <SharePdf chat={chat} document={document} label={s.pdfShare} />
                <DownloadPdf chat={chat} document={document} />
              </>
            )}
          </div>
        </div>
      )}
    </>
  )
  return (
    <section data-card={card.id} data-company={companyId} className={`raised scroll-mt-28 rounded-2xl bg-surface p-4 ${state === 'replaced' ? 'opacity-60' : ''}`}>
      {card.kind === 'document' ? (
        <DocumentCardView card={card} data={data} today={todayIso()} {...(state === 'shown' ? { onUsePrice: (line: string) => chat.usePrice(card.id, line), onAddress: (address: string) => chat.address(card.id, address), onRates: (rates: Parameters<typeof chat.rates>[1]) => chat.rates(card.id, rates) } : {})}>
          {foot}
        </DocumentCardView>
      ) : (
        body
      )}
      {state === 'replaced' && <p className="mt-3 text-[13px] font-medium">{s.replaced}</p>}
      {card.kind !== 'document' && foot}
    </section>
  )
}
