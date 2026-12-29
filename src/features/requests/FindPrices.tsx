/**
 * FIND PRICES: one item of a request, looked up elsewhere and priced
 * (owner, 29 Dec 2026). Tap a shop, it opens with the part typed in; bring back
 * the price; tap the one to use, with a markup. Three steps and no account.
 *
 * Nothing here reads a shop's page: a price is one a person typed.
 */
import { useEffect, useId, useState } from 'react'

import { useCompany } from '../../app/context'
import { RATES_BY, type Rates, todaysRates } from '../../data/rates'
import type { DocumentType } from '../../domain/documents/types'
import { minorUnitsFor } from '../../domain/locale/bank-fields'
import { format } from '../../domain/locale/data/strings'
import { labelInSentence } from '../../domain/locale/profile'
import { money, percentToPpm, ppmToPercent } from '../../domain/money/money'
import { parseAmount } from '../../domain/money/parse'
import { typedMinor } from '../../domain/money/typed'
import { nameOf } from '../../domain/requests/naming'
import { type AskedPrice, type FoundPrice, PRICE_CURRENCIES, SHOPS, cheapestFirst, inHome, rateAsTyped, searchesFor, typedRate, webLink, withMarkup } from '../../domain/requests/prices'
import type { RequestLine } from '../../domain/requests/types'
import { Sheet, SheetHead } from '../../ui/Sheet'
import { formatMoney } from '../customers/formatMoney'

/** What it was asked at before, off our own papers. */
export interface AskedBefore {
  readonly minor: number
  readonly reference: string
  readonly on?: string | undefined
}

export interface FindPricesProps {
  readonly line: RequestLine
  readonly at: number
  readonly of: number
  readonly home: string
  readonly today: string
  readonly before?: AskedBefore | undefined
  /** The markup used on another item of this request, to start from. */
  readonly markupPpm: number
  /** Resolves once it is kept. */
  readonly onPrices: (prices: readonly FoundPrice[], asked: AskedPrice | undefined) => Promise<unknown>
  readonly onAsk: (asked: AskedPrice) => Promise<unknown>
  readonly onGo: (index: number) => void
  readonly onClose: () => void
}

const ANSWER: DocumentType = 'quotation'
const box = 'recessed mt-1 min-h-tap w-full rounded-lg px-3 text-base'
const pill = 'raised tap-scale inline-flex min-h-tap items-center justify-center rounded-full bg-surface px-4 text-sm font-semibold'
const main = 'raised tap-scale min-h-tap w-full rounded-full bg-gradient-to-b from-brand-light to-brand px-4 text-sm font-semibold text-white'
const small = 'text-xs font-medium opacity-70'

/** Between 0 and a thousand per cent, or null where it is not a number. Blank is none. */
const typedPpm = (text: string): number | null => {
  if (text.trim() === '') return 0
  const hundredths = parseAmount(text, { scale: 100 })
  return hundredths === null || hundredths < 0 || hundredths > 100_000 ? null : percentToPpm(hundredths / 100)
}

export function FindPrices({ line, at, of, home, today, before, markupPpm, onPrices, onAsk, onGo, onClose }: FindPricesProps) {
  const { strings, showDate, profile } = useCompany()
  const s = strings.requests
  const id = useId()
  const shown = (minor: number, currency = home): string => formatMoney(money(currency, minor))
  const searches = searchesFor(line)
  const prices = cheapestFirst(line.prices ?? [])

  const [what, setWhat] = useState(searches[0] ?? '')
  const [amount, setAmount] = useState('')
  const [currency, setCurrency] = useState(home)
  const [supplier, setSupplier] = useState('')
  const [link, setLink] = useState('')
  const [rates, setRates] = useState<Rates | null>(null)
  /** Null until somebody changes it: then it is theirs. */
  const [ownRate, setOwnRate] = useState<string | null>(null)
  const [wrong, setWrong] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [picked, setPicked] = useState<{ readonly minor: number; readonly from?: string } | null>(null)
  const [markup, setMarkup] = useState(markupPpm === 0 ? '' : String(ppmToPercent(markupPpm)))

  useEffect(() => {
    let here = true
    void todaysRates().then((found) => here && setRates(found))
    return () => {
      here = false
    }
  }, [])

  const abroad = currency !== home
  const known = abroad ? (rates?.of(currency, home) ?? null) : null
  const rate = ownRate ?? (known === null ? '' : rateAsTyped(known))

  const kept = async (work: () => Promise<unknown>): Promise<boolean> => {
    setBusy(true)
    setWrong(null)
    try {
      await work()
      return true
    } catch {
      setWrong(s.pricesNotSaved)
      return false
    } finally {
      setBusy(false)
    }
  }

  const add = async (): Promise<void> => {
    const minor = typedMinor(amount, currency)
    if (minor === null || minor <= 0) return setWrong(s.pricesNotAmount)
    const rateMicro = abroad ? typedRate(rate) : null
    if (abroad && rateMicro === null) return setWrong(s.pricesNotRate)
    const address = webLink(link)
    if (link.trim() !== '' && address === undefined) return setWrong(s.pricesNotLink)
    const price: FoundPrice = {
      id: crypto.randomUUID(),
      minor,
      currency,
      home,
      homeMinor: inHome(minor, currency, home, rateMicro ?? 0),
      ...(rateMicro === null ? {} : { rateMicro }),
      ...(supplier.trim() === '' ? {} : { supplier: supplier.trim() }),
      ...(address === undefined ? {} : { link: address }),
      foundOn: today,
    }
    if (await kept(() => onPrices([...(line.prices ?? []), price], line.asked))) {
      setAmount('')
      setLink('')
    }
  }

  const ppm = typedPpm(markup)
  const asking = picked === null || ppm === null ? null : withMarkup(picked.minor, ppm)
  const put = async (): Promise<void> => {
    if (picked === null || ppm === null || asking === null) return
    if (await kept(() => onAsk({ minor: asking, currency: home, markupPpm: ppm, ...(picked.from === undefined ? {} : { from: picked.from }) }))) setPicked(null)
  }

  /** Under the price it is for, wherever that is. */
  const asker = (
    <div className="mt-3">
      <label htmlFor={`${id}-markup`} className={small}>{s.pricesMarkup}</label>
      <input id={`${id}-markup`} inputMode="decimal" autoComplete="off" value={markup} onChange={(event) => setMarkup(event.target.value)} className={box} />
      {asking === null ? (
        <p role="alert" className="mt-2 text-sm text-status-bad">{s.pricesNotMarkup}</p>
      ) : (
        <button type="button" disabled={busy} onClick={() => void put()} className={`${main} mt-3`}>{format(s.pricesPut, { price: shown(asking) })}</button>
      )}
    </div>
  )
  const use = (next: { readonly minor: number; readonly from?: string }) => (
    <button type="button" onClick={() => setPicked(next)} className={pill}>{s.pricesUse}</button>
  )

  return (
    <Sheet label={format(s.pricesTitle, { item: nameOf(line) })} onDismiss={onClose}>
      <SheetHead title={of > 1 ? format(s.pricesItem, { n: String(at + 1), total: String(of) }) : s.findPrices} close={strings.common.close} onClose={onClose} />
      <h3 className="text-lg font-bold [overflow-wrap:anywhere]">{nameOf(line)}</h3>

      {line.asked !== undefined && line.asked.currency === home && (
        <p role="status" className="mt-3 rounded-xl bg-status-good/10 p-3 text-sm font-semibold">
          {format(s.pricesSaved, { price: shown(line.asked.minor), label: labelInSentence(profile, ANSWER) })}
        </p>
      )}

      <label htmlFor={`${id}-what`} className={`${small} mt-4 block`}>{s.pricesSearch}</label>
      <input id={`${id}-what`} value={what} onChange={(event) => setWhat(event.target.value)} className={box} />
      {searches.length > 1 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {searches.filter((each) => each !== what).map((each) => (
            <button key={each} type="button" onClick={() => setWhat(each)} className="min-h-tap max-w-full rounded-full border border-edge/20 px-3 text-start text-xs [overflow-wrap:anywhere]">{each}</button>
          ))}
        </div>
      )}
      {what.trim() !== '' && (
        <>
          <h4 className="mt-4 text-sm font-semibold">{s.pricesWhere}</h4>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {SHOPS.map((shop) => (
              <a
                key={shop.id}
                href={shop.search(what.trim())}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  // Where they are going is where the next price is from.
                  if (shop.currency === undefined) return
                  setSupplier(shop.name)
                  if (shop.currency !== currency && amount === '') {
                    setCurrency(shop.currency)
                    setOwnRate(null)
                  }
                }}
                className={pill}
              >
                {shop.name}
              </a>
            ))}
          </div>
          <p className="mt-2 text-xs opacity-70">{s.pricesHow}</p>
        </>
      )}

      <form
        noValidate
        className="mt-5"
        onSubmit={(event) => {
          event.preventDefault()
          if (!busy) void add()
        }}
      >
        <div className="grid grid-cols-[2fr_1fr] gap-2">
          <div>
            <label htmlFor={`${id}-amount`} className={small}>{s.pricesAmount}</label>
            <input id={`${id}-amount`} inputMode="decimal" autoComplete="off" value={amount} onChange={(event) => setAmount(event.target.value)} className={box} />
          </div>
          <div>
            <label htmlFor={`${id}-currency`} className={small}>{s.pricesCurrency}</label>
            <select
              id={`${id}-currency`}
              value={currency}
              onChange={(event) => {
                setCurrency(event.target.value)
                setOwnRate(null)
              }}
              className={box}
            >
              {[...new Set([home, 'NGN', ...PRICE_CURRENCIES])].map((code) => (
                <option key={code} value={code}>{code}</option>
              ))}
            </select>
          </div>
        </div>
        {abroad && (
          <div className="mt-2">
            <label htmlFor={`${id}-rate`} className={small}>{format(s.pricesRate, { home, currency })}</label>
            <input id={`${id}-rate`} inputMode="decimal" autoComplete="off" value={rate} onChange={(event) => setOwnRate(event.target.value)} className={box} />
            <p className="mt-1 text-xs opacity-70">
              {known === null || rates === null ? s.pricesRateNone : format(s.pricesRateOn, { day: showDate(rates.on) })}{' '}
              {known !== null && <a href={RATES_BY} target="_blank" rel="noopener noreferrer" className="underline">{s.pricesRatesBy}</a>}
            </p>
          </div>
        )}
        {/* One box to start with: the rest is for when there is a price to say it of. */}
        {amount !== '' && (
          <>
            <label htmlFor={`${id}-supplier`} className={`${small} mt-2 block`}>{s.pricesSupplier}</label>
            <input id={`${id}-supplier`} value={supplier} onChange={(event) => setSupplier(event.target.value)} className={box} />
            <label htmlFor={`${id}-link`} className={`${small} mt-2 block`}>{s.pricesLink}</label>
            <input id={`${id}-link`} type="url" inputMode="url" value={link} onChange={(event) => setLink(event.target.value)} className={box} />
          </>
        )}
        {wrong !== null && <p role="alert" className="mt-2 text-sm text-status-bad">{wrong}</p>}
        <button type="submit" disabled={busy} className={`${main} mt-3`}>{s.pricesAdd}</button>
      </form>

      {before !== undefined && (
        <div className="mt-5 rounded-xl bg-surface p-3">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm">
              <span className="block font-semibold tabular-nums">{format(s.pricesBefore, { price: shown(before.minor) })}</span>
              {before.reference !== '' && <span className="block text-xs opacity-70">{before.on === undefined ? before.reference : format(s.pricesBeforeWho, { reference: before.reference, day: showDate(before.on) })}</span>}
            </p>
            {use({ minor: before.minor })}
          </div>
          {picked !== null && picked.from === undefined && asker}
        </div>
      )}

      <h4 className="mt-5 text-sm font-semibold">{s.pricesFound}</h4>
      {prices.length === 0 ? (
        <p className="mt-1 text-sm opacity-70">{s.pricesNone}</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {prices.map((price) => (
            <li key={price.id} className="rounded-xl bg-surface p-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 text-sm">
                  <p className="text-base font-bold tabular-nums">{shown(price.homeMinor, price.home)}</p>
                  {price.rateMicro !== undefined && (
                    <p className="text-xs tabular-nums opacity-70">{format(s.pricesAt, { price: shown(price.minor, price.currency), rate: shown(inHome(minorUnitsFor(price.currency), price.currency, price.home, price.rateMicro), price.home) })}</p>
                  )}
                  <p className="mt-1 [overflow-wrap:anywhere]">
                    {price.link === undefined ? (price.supplier ?? s.pricesUnnamed) : (
                      <a href={price.link} target="_blank" rel="noopener noreferrer" className="font-semibold underline">{price.supplier ?? new URL(price.link).hostname}</a>
                    )}
                  </p>
                  <p className="text-xs opacity-70">{format(s.pricesOn, { day: showDate(price.foundOn) })}</p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  {price.home === home && use({ minor: price.homeMinor, from: price.id })}
                  {line.asked?.from === price.id && <span className="text-xs font-semibold">{s.pricesUsing}</span>}
                  <button
                    type="button"
                    disabled={busy}
                    aria-label={s.pricesRemove}
                    onClick={() => void kept(() => onPrices((line.prices ?? []).filter((each) => each.id !== price.id), line.asked?.from === price.id ? undefined : line.asked))}
                    className="min-h-tap min-w-tap text-lg leading-none opacity-70"
                  >
                    ✕
                  </button>
                </div>
              </div>
              {picked?.from === price.id && asker}
            </li>
          ))}
        </ul>
      )}

      {of > 1 && (
        <div className="mt-5 grid grid-cols-2 gap-2">
          {at > 0 ? <button type="button" onClick={() => onGo(at - 1)} className={pill}>{s.pricesPrevious}</button> : <span />}
          {at < of - 1 && <button type="button" onClick={() => onGo(at + 1)} className={pill}>{s.pricesNext}</button>}
        </div>
      )}
    </Sheet>
  )
}
