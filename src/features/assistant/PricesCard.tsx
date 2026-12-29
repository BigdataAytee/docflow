/** What parts sell for on the web: each price as its page has it, and the way to that page (owner, 29 Dec 2026). */
import { useCompany } from '../../app/context'
import { format } from '../../domain/locale/data/strings'
import { money } from '../../domain/money/money'
import type { PartPrices, WebPrice } from '../../domain/requests/webPrices'
import { formatMoney } from '../customers/formatMoney'

const SMALL = 'raised tap-scale inline-flex min-h-tap items-center rounded-full bg-surface px-4 text-[13px] font-semibold disabled:opacity-60'

export function PricesCard({ parts, home, busy, onUse }: { readonly parts: readonly PartPrices[]; readonly home: string; readonly busy: boolean; readonly onUse: (said: string) => void }) {
  const { strings } = useCompany()
  const s = strings.assistant.web
  const row = ({ link, shop, title, price, homeMinor }: WebPrice, part: string) => {
    const asked = price === undefined ? undefined : `${price.from === true ? `${s.from} ` : ''}${formatMoney(money(price.currency, price.minor))}`
    const ours = homeMinor === undefined ? undefined : formatMoney(money(home, homeMinor))
    return (
      <li key={`${link} ${asked ?? ''}`} className="py-3">
        <p className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span className="text-sm font-semibold [overflow-wrap:anywhere]">{shop}</span>
          <span className="text-sm font-semibold tabular-nums">{ours === undefined ? (asked ?? s.noPrice) : `${price?.from === true ? `${s.from} ` : ''}${ours}`}</span>
        </p>
        <p className="mt-0.5 flex flex-wrap justify-between gap-x-3 text-[13px] opacity-80">
          <span className="min-w-0 [overflow-wrap:anywhere]">{title}</span>
          {ours !== undefined && ours !== asked && <span className="tabular-nums">{asked}</span>}
        </p>
        <p className="mt-2 flex flex-wrap gap-2">
          <a href={link} target="_blank" rel="noopener noreferrer" aria-label={`${s.see}: ${shop}`} className={SMALL}>
            {s.see}
          </a>
          {ours !== undefined && (
            <button type="button" disabled={busy} aria-label={`${s.use}: ${ours}, ${shop}`} onClick={() => onUse(format(s.useSaid, { price: ours, part, shop }))} className={SMALL}>
              {s.use}
            </button>
          )}
        </p>
      </li>
    )
  }
  return (
    <>
      {parts.map(({ part, rows, problem }) => (
        <section key={part} aria-label={format(s.title, { part })} className="mt-3 first:mt-0">
          <h3 className="text-sm font-semibold [overflow-wrap:anywhere]">{format(s.title, { part })}</h3>
          {rows.length === 0 ? <p className="mt-1 text-sm">{problem === undefined ? s.none : s[problem]}</p> : <ul className="divide-y divide-edge/10">{rows.map((each) => row(each, part))}</ul>}
        </section>
      ))}
      {parts.some(({ rows }) => rows.length > 0) && <p className="mt-1 text-[13px]">{s.check}</p>}
    </>
  )
}
