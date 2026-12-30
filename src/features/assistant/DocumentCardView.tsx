/**
 * A document that does not exist yet, as it will look, with what a person
 * should know before saying yes: what the markup is, where each price came
 * from, what has none, and what nobody was sure of.
 */
import type { ReactNode } from 'react'

import { shownTotalOf } from '../../app/derive'
import { mustCancelFirst } from '../../app/assistant/correct'
import { type PageContext, pageOf } from '../../app/page'
import type { AppData } from '../../app/store'
import { useCompany } from '../../app/context'
import { carriesMoney } from '../../domain/documents/types'
import { format } from '../../domain/locale/data/strings'
import { displayLabels } from '../../domain/locale/profile'
import { PercentField } from '../../ui/PercentField'
import { regionProfile } from '../../features/settings/region'
import { money, percentToPpm } from '../../domain/money/money'
import { formatMoney } from '../customers/formatMoney'
import { LivePreview } from '../documents/LivePreview'
import { type DocumentCard, NEW_CUSTOMER, addressOf, type PastPrice, draftFrom, priceOf } from './cards'
import { titleOf } from '../../domain/requests/title'

const taxName = (region: string, otherwise: string): string => {
  try {
    return regionProfile(region).taxLabel
  } catch {
    return otherwise
  }
}

export function DocumentCardView({
  card,
  data,
  today,
  onUsePrice,
  onAddress,
  onRates,
  children,
}: {
  readonly card: DocumentCard
  readonly data: AppData
  readonly today: string
  /** Absent once the card is saved or replaced: there is nothing left to change. */
  readonly onUsePrice?: (lineId: string) => void
  readonly onAddress?: (address: string) => void
  readonly onRates?: (rates: Pick<DocumentCard, 'discountRatePpm' | 'taxRatePpm' | 'whtRatePpm'>) => void
  /** What to do with it, straight under it: past the notes nobody looks for a button. */
  readonly children?: ReactNode
}) {
  const { strings, profile, showDate } = useCompany()
  const s = strings.assistant
  const { newCustomer } = card
  const draft = draftFrom(card, data.company?.id ?? '', data.company?.defaultSignatureAssetId)
  const context: PageContext = { profile, strings, today }
  const to = addressOf(card, data.customers)
  const given = to?.wanted === true && card.customerAddress !== undefined ? { address: card.customerAddress } : {}
  const customers =
    newCustomer === undefined
      ? data.customers.map((each) => (each.id === card.customerId ? { ...each, ...given } : each))
      : [...data.customers, { ...newCustomer, ...given, id: NEW_CUSTOMER, companyId: draft.companyId, labels: [] }]
  const { document, design, composeOptions } = pageOf({ ...data, customers }, draft, context)
  const total = shownTotalOf(draft)
  const priced = carriesMoney(card.type)
  const amount = (minor: number): string => formatMoney(money(card.currency, minor))
  const blank = priced ? card.lines.filter((line) => line.baseMinor === undefined) : []
  const said = (line: string, { reference, on, unitPriceMinor }: PastPrice, [dated, saved]: readonly [string, string]): string =>
    format(reference === '' ? saved : dated, { line, price: amount(unitPriceMinor), document: reference, date: on === undefined ? '' : showDate(on) })

  const rates: [key: 'taxRatePpm' | 'whtRatePpm' | 'discountRatePpm', label: string][] = [
    ['taxRatePpm', `${taxName(data.company?.localeRegion ?? '', strings.settings.tax)} %`],
    ...(card.type === 'invoice' ? [['whtRatePpm', s.withholdingPercent] as ['whtRatePpm', string]] : []),
    ['discountRatePpm', `${strings.totals.discount} %`],
  ]
  const facts: ReactNode[] = []
  const fact = (key: string, body: ReactNode): void => void facts.push(<li key={key}>{body}</li>)
  if (card.corrects !== undefined) {
    const { original } = card.corrects
    const reference = original.issuedReference ?? ''
    fact('corrects', format(s.corrects, { reference }))
    if (mustCancelFirst(original)) fact('cancel', <strong className="font-semibold">{format(s.cancelFirst, { reference })}</strong>)
  }
  if (newCustomer !== undefined) fact('new', format(s.newCustomer, { name: newCustomer.name }))
  else if (card.customerId === undefined) fact('nobody', s.noCustomer)
  if (priced && card.markupPpm > 0 && blank.length < card.lines.length) fact('markup', format(s.markup, { percent: card.markupPpm / 10_000 }))
  if (priced && card.orderTotalMinor !== undefined)
    fact('order', total?.minor === card.orderTotalMinor ? s.asOrder : <strong className="font-semibold">{format(s.notAsOrder, { total: amount(card.orderTotalMinor) })}</strong>)
  if (blank.length > 0) fact('blank', <strong className="font-semibold">{format(s.blank, { count: blank.length })}</strong>)
  for (const line of card.lines) {
    if (line.quantityUnsure === true) fact(`q${line.id}`, format(s.checkQuantity, { line: line.description }))
    if (priced && line.from !== undefined) fact(`f${line.id}`, said(line.description, line.from, [s.pricedFrom, s.pricedFromSaved]))
    if (priced && line.baseMinor === undefined && line.offer !== undefined)
      fact(
        `o${line.id}`,
        <span className="flex flex-wrap items-center gap-2">
          <span>{said(line.description, line.offer, [s.lastTime, s.lastSaved])}</span>
          {onUsePrice !== undefined && (
            <button type="button" onClick={() => onUsePrice(line.id)} className="raised tap-scale min-h-tap rounded-full bg-surface px-4 text-[13px] font-semibold">
              {format(s.use, { price: amount(priceOf({ ...line, baseMinor: line.offer.unitPriceMinor }, card.markupPpm) ?? 0) })}
            </button>
          )}
        </span>,
      )
  }
  const request = data.requests.find(({ id }) => id === card.requestId)
  if (card.type === 'quotation' && request !== undefined) fact('answers', format(s.answers, { number: titleOf(request) }))
  else if (card.fileIds.length > 0) fact('keeps', s.keepsFiles)

  return (
    <>
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-sm font-semibold">{displayLabels(profile, card.type, null).printedTitle}</h3>
        {total !== null && <p className="text-lg font-bold tabular-nums">{formatMoney(total)}</p>}
      </div>
      <div className="mt-2 overflow-hidden rounded-xl border border-edge/10">
        <LivePreview document={document} templateId={design.templateId} composeOptions={composeOptions} brandColour={design.brandColour} />
      </div>
      {children}
      {(card.type === 'invoice' || card.type === 'quotation') && onRates !== undefined && (
        <div className="mt-3 flex flex-wrap gap-3">
          {rates.map(([key, label]) => (
            <label key={key} className="flex min-w-[92px] flex-1 flex-col justify-end text-[13px] font-semibold">
              {label}
              <PercentField value={(card[key] ?? 0) / 10_000} onValue={(percent) => onRates({ [key]: percentToPpm(percent) })} label={label} className="recessed mt-1 min-h-tap w-full rounded-xl px-3 text-base font-normal tabular-nums" />
            </label>
          ))}
        </div>
      )}
      {to?.wanted === true && onAddress !== undefined && (
        <label className="mt-3 block text-[13px] font-semibold">
          {format(s.askAddress, { name: to.name })}
          <textarea
            rows={3}
            value={card.customerAddress ?? ''}
            onChange={(event) => onAddress(event.target.value)}
            className="recessed mt-1 w-full rounded-xl px-3 py-2 text-sm font-normal"
          />
          <span className="mt-1 block text-xs font-normal opacity-70">{s.askAddressWhat}</span>
        </label>
      )}
      {facts.length > 0 && <ul className="mt-3 space-y-1.5 text-[13px] [overflow-wrap:anywhere]">{facts}</ul>}
    </>
  )
}
