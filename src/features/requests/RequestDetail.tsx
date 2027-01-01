/**
 * ONE ENQUIRY (the owner's decision of 22 Dec 2026).
 *
 * The pages, the details read off them, the four dates, and TWO options:
 * create the quotation, or done. The record was saved before this screen was
 * drawn, so neither is a decision about keeping it — Done writes nothing, and
 * walking away does exactly what Done does. The bar stays in reach because
 * the pages can run several screens long and "done" is the ordinary answer.
 *
 * EVERYTHING EXTRACTED IS EDITABLE, and that is not a nicety: §N says missing
 * fields stay blank and uncertain ones are never resolved by guessing, which
 * only works if a person can fill them in afterwards. Each field saves when it
 * loses focus — the same way the builder's own fields do — so nothing is lost
 * by walking away, and `changedAt` moves with it.
 *
 * THE STATUS IS NOT ON THIS SCREEN AS A CONTROL. There is no toggle, no
 * "mark as quoted": quoted means a live quotation names this request, and the
 * only way to make that true is the button that makes one.
 */

import { type ReactNode, useState } from 'react'

import { useCompany } from '../../app/context'
import { labelInSentence } from '../../domain/locale/profile'
import { format } from '../../domain/locale/data/strings'
import { DeleteSheet, Icon, StatusBadge } from '../../ui'
import { liveQuotationFor, quotedAt, statusOf, urgencyOf } from '../../domain/requests/status'
import type { LinkedQuotation } from '../../domain/requests/status'
import { readingOf, type PageFile, type RequestLine, type RequestPage, type RequestPatch, type RequestRecord } from '../../domain/requests/types'
import { money } from '../../domain/money/money'
import { formatMoney } from '../customers/formatMoney'
import { Field } from './Field'
import { highlights, matchRequest } from './match'
import { ReadingNote, understood } from './Reading'
import { Offered } from './Offered'
import { offeredOn } from './details'
import { nameOf, wordedAs } from '../../domain/requests/naming'
import { PageViewer } from './PageViewer'
import { fullPage, smallPage, type ImageOf } from './preview'
import { SheetPage, isSheet } from './SheetTable'
import { Thumb } from './Thumb'
import { Marked } from './Why'
import { Sheet } from '../../ui/Sheet'
import { titleOf } from '../../domain/requests/title'
import { isOrder, orderNumberOn } from '../../domain/requests/order'
import { CallIt } from './CallIt'
import { nextStep } from './nextStep'

export interface RequestDetailProps {
  readonly request: RequestRecord
  /** What was searched for to get here, or nothing. */
  readonly find?: string
  /** Null when they could not be read. */
  readonly quotations: readonly LinkedQuotation[] | null
  /** The quotation's own reference, for the line that names it. */
  readonly referenceOf: (quotationId: string) => string | undefined
  readonly imageOf: ImageOf
  readonly customerName?: string | undefined
  readonly today: string
  readonly onPatch: (patch: RequestPatch) => void
  /** Back to the box. It saves nothing, because it is all saved already. */
  readonly onDone: () => void
  /** Absent when it cannot be made now. */
  readonly onCreateQuotation?: () => void
  /** Only where there is an assistant to ask. */
  readonly onAsk?: () => void
  readonly onOpenQuotation: (quotationId: string) => void
  readonly onAddPage: () => void
  /** Looks an item up elsewhere. Absent where a price could go nowhere. */
  readonly onFindPrices?: (index: number) => void
  /** Another try at a page nobody managed to read. */
  readonly onReadAgain: (page: RequestPage) => void
  /** What was read off the pictures, agreed to or turned down. */
  readonly onAgree: () => void
  readonly onDecline: () => void
  /** What it is called, or '' for no number of its own. */
  readonly onCall: (name: string) => void
  /** The details of these, asked for again. */
  readonly onAskAgain: (pages: readonly RequestPage[]) => void
  /** What a person says is on a page the reader could not make out. */
  readonly onTypeIn: (page: RequestPage, text: string) => void
  /** Hands over the file a page came from. */
  readonly onOpenFile: (file: PageFile) => void
  /** To the other list: it was dropped in the wrong one. Absent where it cannot go. */
  readonly onTurn?: () => void
  readonly onDelete: () => void
  /** The order that came for it, or the request it is for. */
  readonly linked?: ReactNode
  /** The papers that came of it. */
  readonly related?: ReactNode
}

export function RequestDetail({
  request,
  find = '',
  quotations: linked,
  referenceOf,
  imageOf,
  customerName,
  today,
  onPatch,
  onDone,
  onCreateQuotation,
  onAsk,
  onOpenQuotation,
  onAddPage,
  onFindPrices,
  onReadAgain,
  onTypeIn,
  onAgree,
  onDecline,
  onCall,
  onAskAgain,
  onOpenFile,
  onTurn,
  onDelete,
  linked: beside,
  related,
}: RequestDetailProps) {
  const { showDate, strings, profile } = useCompany()
  /** The same screen, for what a customer sent when they said yes. */
  const order = isOrder(request)
  const [zoomed, setZoomed] = useState<number | null>(null)
  const [sheet, setSheet] = useState(false)
  const [deleting, setDeleting] = useState(false)
  /** The page whose words are being typed in. */
  const [typing, setTyping] = useState<string | null>(null)
  const typable = request.pages.find((page) => readingOf(page) !== 'waiting')

  /* A page whose picture is gone still says so: a row that quietly vanished is
     how a lost screenshot goes unnoticed for a month. */
  const alone = request.pages.length === 1
  /** Somebody is to copy down what this says, so all of it is shown, and large. */
  const byHand = (page: RequestPage): boolean =>
    page.assetId !== undefined && (typing === page.id || (page.reading === 'poor' && !understood(page)))
  const previewOf = (page: RequestPage) =>
    (alone || byHand(page) ? fullPage : smallPage)(page, imageOf, strings.requests.pageMissing, strings.requests.fileUnnamed)

  /** Each original once, however many pages came out of it. */
  const files = [
    ...new Map(request.pages.flatMap(({ file }) => (file?.assetId === undefined ? [] : [[file.assetId, file]]))).values(),
  ]

  const hit = find === '' ? null : matchRequest(request, find, customerName)

  const quotations = linked ?? []
  const live = liveQuotationFor(request, quotations)
  const quoted = statusOf(request, quotations) === 'quoted'
  const urgency = order ? 'none' : urgencyOf(request, today)
  const answered = quotedAt(request, quotations)

  /** A patch always moves the fourth of the four dates. */
  const patch = (next: RequestPatch): void =>
    onPatch({ ...next, changedAt: new Date().toISOString() })

  const editLine = (index: number, next: Partial<RequestLine>): void =>
    patch({
      lineItems: request.lineItems.map((line, at) => {
        if (at !== index) return line
        // Its short name was taken from the words that have just been changed.
        const { name: _old, ...rest } = line
        return { ...('description' in next ? rest : line), ...next }
      }),
    })

  return (
    <section className="px-4 pt-4" aria-label={titleOf(request)}>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-bold tabular-nums [overflow-wrap:anywhere]">{titleOf(request)}</h1>
        {!order && titleOf(request) !== request.number && <span className="text-xs opacity-70 tabular-nums">{request.number}</span>}
        {linked !== null && !order && (
          <StatusBadge
            status={quoted ? 'quoted' : 'not_quoted'}
            tone={quoted ? 'good' : 'info'}
            label={quoted ? strings.requests.quoted : strings.requests.notQuoted}
          />
        )}
        {urgency !== 'none' && (
          <StatusBadge
            status={urgency === 'passed' ? 'overdue' : 'due_soon'}
            tone={urgency === 'passed' ? 'bad' : 'warn'}
            label={urgency === 'passed' ? strings.requests.overdue : strings.requests.dueSoon}
          />
        )}
        <button
          type="button"
          onClick={() => setSheet(true)}
          aria-label={strings.requests.actions}
          className="ms-auto min-h-tap rounded-full px-3 text-sm font-semibold"
        >
          ···
        </button>
      </div>

      <CallIt request={request} onCall={onCall} className="mt-3" />

      {beside}

      {/* The quotation that answers this, named on the enquiry it answers. */}
      {live !== undefined && (
        <button
          type="button"
          onClick={() => onOpenQuotation(live.id)}
          className="raised tap-scale mt-3 w-full rounded-xl bg-surface p-3 text-start text-sm"
        >
          {/*
            A DRAFT HAS NO REFERENCE, and the walk printed what happens when
            you reach for the nearest string anyway: "Answered by This is
            still a draft." — a sentence wedged into the middle of another.
          */}
          {referenceOf(live.id) === undefined
            ? format(strings.requests.answeredByDraft, {
                label: labelInSentence(profile, 'quotation'),
              })
            : format(strings.requests.answeredBy, { reference: referenceOf(live.id) ?? '' })}
          <span className="block text-xs opacity-70">{strings.requests.openQuotation}</span>
        </button>
      )}

      {/* Arrived from a search: straight to the page that has it. */}
      {hit?.page !== undefined && (
        <button
          type="button"
          onClick={() => setZoomed(hit.page ?? 0)}
          className="raised tap-scale mt-3 w-full rounded-xl bg-surface p-3 text-start text-sm"
        >
          <span className="block font-semibold">
            {format(strings.requests.foundOn, { n: String(hit.page + 1) })}
          </span>
          <span className="block text-xs [overflow-wrap:anywhere]">
            <Marked {...hit.excerpt} />
          </span>
        </button>
      )}

      {/* THE PICTURE FIRST. It is what the enquiry is; the rest was read off it. */}
      <h2 className="sr-only">{strings.requests.pages}</h2>
      <ul className="mt-4 grid grid-cols-2 gap-2">
        {request.pages.map((page, index) => (
          <li key={page.id} className={alone || byHand(page) || isSheet(page) ? 'col-span-2' : ''}>
            {isSheet(page) ? (
              <div className="overflow-hidden rounded-lg border border-edge/10">
                <SheetPage page={page} lit={find === '' ? [] : highlights(page, find)} />
              </div>
            ) : (
            <button
              type="button"
              onClick={() => setZoomed(index)}
              aria-label={format(strings.requests.pageAlt, { n: String(index + 1) })}
              className="tap-scale block w-full rounded-lg"
            >
              <Thumb preview={previewOf(page)} whole={byHand(page)} className={byHand(page) ? 'w-full' : alone ? 'h-72 w-full' : 'h-60 w-full'} />
            </button>
            )}
            <ReadingNote
              page={page}
              onRetry={() => onReadAgain(page)}
              onType={(text) => onTypeIn(page, text)}
              typing={typing === page.id}
              onTyping={(now) => setTyping(now ? page.id : null)}
            />
          </li>
        ))}
      </ul>
      {files.map((file) => (
        <button
          key={file.assetId}
          type="button"
          onClick={() => onOpenFile(file)}
          className="raised tap-scale me-2 mt-2 min-h-tap max-w-full rounded-full bg-surface px-4 text-sm font-semibold [overflow-wrap:anywhere]"
        >
          {format(strings.requests.fileSave, { name: file.name === '' ? strings.requests.fileUnnamed : file.name })}
        </button>
      ))}
      <button
        type="button"
        onClick={onAddPage}
        className="raised tap-scale mt-2 min-h-tap rounded-full bg-surface px-4 text-sm font-semibold"
      >
        {strings.requests.addPage}
      </button>

      <Offered request={request} onAgree={onAgree} onDecline={onDecline} onAgain={onAskAgain} />

      <div className="mt-4 grid gap-3">
        <Field
          label={order ? strings.requests.orderBuyer : strings.requests.buyer}
          value={customerName ?? request.buyerName ?? ''}
          placeholder={strings.requests.buyerUnknown}
          onSave={(next) => patch({ buyerName: next })}
        />
        <Field
          label={order ? strings.requests.orderNumber : strings.requests.reference}
          value={order ? orderNumberOn(request) : (request.buyerReference ?? '')}
          placeholder={strings.requests.referenceNone}
          onSave={onCall}
        />
        <Field
          label={strings.requests.deadline}
          value={request.deadlineAt ?? ''}
          shown={request.deadlineAt ? showDate(request.deadlineAt) : ''}
          placeholder={strings.requests.noDeadline}
          type="date"
          onSave={(next) => patch({ deadlineAt: next })}
        />
        <Field
          label={strings.requests.delivery}
          value={request.deliveryLocation ?? ''}
          placeholder={strings.requests.deliveryNone}
          onSave={(next) => patch({ deliveryLocation: next })}
        />
      </div>

      <h2 className="mt-5 text-sm font-semibold">{order ? strings.requests.orderItems : strings.requests.items}</h2>
      <p className="text-xs opacity-70">{strings.requests.readOff}</p>
      {request.lineItems.length === 0 ? (
        <p className="mt-2 text-sm opacity-70">{strings.requests.itemsNone}</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {request.lineItems.map((line, index) => (
            <li key={`${line.description}-${index}`} className="rounded-xl bg-surface p-3">
              {/*
                EACH FIELD SAYS WHAT IT IS, which the walk had to teach this
                screen: all three lines read "What they asked for / Their
                reference / Qty", because the section heading was reused as
                the label of every field under it. A reader hears those
                labels one after another with no idea which row it is in.
              */}
              {nameOf(line) !== line.description && <p className="mb-1 text-sm font-semibold [overflow-wrap:anywhere]">{wordedAs(line, 'short')}</p>}
              <Field
                label={strings.items.description}
                value={line.description}
                placeholder={strings.requests.itemsNone}
                onSave={(next) => editLine(index, { description: next })}
              />
              <div className="mt-2 grid grid-cols-2 gap-2">
                <Field
                  label={strings.requests.partNumber}
                  value={line.itemNumber ?? ''}
                  placeholder={strings.requests.referenceNone}
                  onSave={(next) => editLine(index, { itemNumber: next })}
                />
                <Field
                  label={strings.items.quantity}
                  value={line.quantityMilli === 0 ? '' : String(line.quantityMilli / 1000)}
                  placeholder={strings.requests.offerNoQuantity}
                  onSave={(next) => {
                    const amount = Number(next.replace(',', '.'))
                    if (Number.isFinite(amount) && amount > 0) {
                      editLine(index, { quantityMilli: Math.round(amount * 1000) })
                    }
                  }}
                />
              </div>
              {onFindPrices !== undefined && line.description.trim() !== '' && (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <button type="button" onClick={() => onFindPrices(index)} aria-label={format(strings.requests.pricesTitle, { item: nameOf(line) })} className="raised tap-scale min-h-tap rounded-full bg-surface px-4 text-sm font-semibold">
                    {strings.requests.findPrices}
                  </button>
                  {line.asked !== undefined && (
                    <span className="text-sm font-semibold tabular-nums">{format(strings.requests.pricesYours, { price: formatMoney(money(line.asked.currency, line.asked.minor)) })}</span>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {/* THE FOUR DATES, each with the question it answers. */}
      <dl className="mt-5 grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
        <div>
          <dt className="opacity-70">{strings.requests.received}</dt>
          <dd className="tabular-nums">{showDate(request.receivedAt)}</dd>
        </div>
        <div>
          <dt className="opacity-70">{strings.requests.changed}</dt>
          <dd className="tabular-nums">{showDate(request.changedAt.slice(0, 10))}</dd>
        </div>
        {!order && (
          <div>
            <dt className="opacity-70">{strings.requests.quotedOn}</dt>
            <dd className="tabular-nums">{linked === null ? strings.unavailable.figure : answered === undefined ? '—' : showDate(answered.slice(0, 10))}</dd>
          </div>
        )}
      </dl>

      <div className="mt-5">{related}</div>

      {/* THE TWO OPTIONS. §G: the last control is not under the system bar. */}
      {onAsk !== undefined && (
        <button type="button" onClick={onAsk} className="raised tap-scale mt-5 flex min-h-tap items-center gap-2 rounded-full bg-surface px-4 text-sm font-semibold">
          <Icon name="sparkles" size={1.1} />
          {strings.assistant.askAbout}
        </button>
      )}
      <div className="glass-solid sticky bottom-0 z-10 -mx-4 mt-6 flex flex-wrap gap-2 border-t border-edge/5 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {live === undefined && onCreateQuotation !== undefined && (
          <button
            type="button"
            onClick={onCreateQuotation}
            className="raised tap-scale min-h-tap flex-[2] rounded-full bg-gradient-to-b from-brand-light to-brand px-4 text-sm font-semibold text-white"
          >
            {/*
              THE WORD FOR THE ANSWER DOCUMENT COMES FROM THE LOCALE (Rule #4).
              "Quotation" in Lagos, "quote" in Manchester, "estimate" in parts of
              the trade — and the button that makes one has to say what this
              business calls it.
            */}
            {format(offeredOn(request) === null ? strings.requests.createQuotation : strings.requests.offerUseAndQuote, {
              label: labelInSentence(profile, 'quotation'),
            })}
          </button>
        )}
        <button
          type="button"
          onClick={onDone}
          className="raised tap-scale min-h-tap flex-1 rounded-full bg-surface px-4 text-sm font-semibold"
        >
          {strings.requests.done}
        </button>
      </div>

      {zoomed !== null && (
        <PageViewer
          count={request.pages.length}
          pageAt={(index) => {
            const page = request.pages[index]
            return page === undefined
              ? undefined
              : fullPage(page, imageOf, strings.requests.pageMissing, strings.requests.fileUnnamed)
          }}
          start={zoomed}
          find={find}
          title={titleOf(request)}
          onClose={() => setZoomed(null)}
          next={nextStep(request, { quotations: linked, onQuote: onCreateQuotation, onOpenQuotation }, strings, profile)}
        />
      )}

      {sheet && (
        <Sheet label={strings.requests.actions} onDismiss={() => setSheet(false)}>
          <h2 className="text-sm font-semibold">{strings.requests.actions}</h2>
          {typable !== undefined && (
            <button
              type="button"
              onClick={() => {
                setSheet(false)
                setTyping(typable.id)
              }}
              className="mt-3 min-h-tap w-full rounded-full px-4 text-sm font-semibold"
            >
              {(typable.typed ?? '') === '' ? strings.requests.typeIn : strings.requests.typedChange}
            </button>
          )}
          {onTurn !== undefined && (
            <button
              type="button"
              onClick={() => {
                setSheet(false)
                onTurn()
              }}
              className="mt-3 min-h-tap w-full rounded-full px-4 text-sm font-semibold"
            >
              {order ? strings.requests.orderMoveBack : strings.requests.orderMove}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setSheet(false)
              setDeleting(true)
            }}
            className="mt-3 min-h-tap w-full rounded-full px-4 text-sm font-semibold text-status-bad"
          >
            {order ? strings.requests.orderDelete : strings.requests.delete}
          </button>
          <button
            type="button"
            onClick={() => setSheet(false)}
            className="mt-1 min-h-tap w-full rounded-full px-4 text-sm font-semibold"
          >
            {strings.common.cancel}
          </button>
        </Sheet>
      )}
      {deleting && (
        <DeleteSheet
          name={titleOf(request)}
          action={order ? strings.requests.orderDelete : strings.requests.delete}
          onConfirm={() => {
            setDeleting(false)
            onDelete()
          }}
          onCancel={() => setDeleting(false)}
        />
      )}
    </section>
  )
}
