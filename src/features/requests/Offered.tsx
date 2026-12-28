/**
 * "IS THIS RIGHT?" What a picture asks for, before any of it is on the record.
 *
 * One tap puts it there and everything can be changed afterwards, so nothing
 * here is a form. What was not on the picture is said to be missing.
 */
import { useCompany } from '../../app/context'
import { format } from '../../domain/locale/data/strings'
import type { FoundOnPage, RequestPage, RequestRecord } from '../../domain/requests/types'
import { backAt } from '../assistant/Allowance'
import { LASTING, offeredOn } from './details'
import { Moving } from './Reading'

const MAIN = 'raised tap-scale min-h-tap flex-1 rounded-full bg-gradient-to-b from-brand-light to-brand px-4 text-sm font-semibold text-white [overflow-wrap:anywhere]'
const OTHER = 'raised tap-scale min-h-tap flex-1 rounded-full bg-surface px-4 text-sm font-semibold [overflow-wrap:anywhere]'

function Found({ found }: { readonly found: FoundOnPage }) {
  const { strings, showDate } = useCompany()
  const s = strings.requests
  const rows = [
    [s.buyer, found.buyerName],
    [s.reference, found.buyerReference],
    [s.deadline, found.deadlineAt === undefined ? (found.deadlineSaid === undefined ? undefined : format(s.offerDeadline, { said: found.deadlineSaid })) : showDate(found.deadlineAt)],
    [s.delivery, found.deliveryLocation],
  ] as const
  const missing = rows.filter(([, value]) => value === undefined).map(([label]) => label)
  return (
    <>
      <dl className="mt-2 space-y-1.5 text-sm">
        {rows.map(([label, value]) =>
          value === undefined ? null : (
            <div key={label}>
              <dt className="text-[11px] font-medium opacity-70">{label}</dt>
              <dd className="[overflow-wrap:anywhere]">{value}</dd>
            </div>
          ),
        )}
      </dl>
      {found.lineItems.length > 0 && (
        <ul aria-label={s.items} className="mt-3 divide-y divide-edge/10 border-y border-edge/10 text-sm">
          {found.lineItems.map((line, index) => (
            <li key={index} className="flex items-start justify-between gap-3 py-2">
              <span className="min-w-0 [overflow-wrap:anywhere]">
                {line.itemNumber !== undefined && <span className="block font-semibold">{line.itemNumber}</span>}
                {line.description !== line.itemNumber && line.description}
              </span>
              <span className="shrink-0 tabular-nums">
                {line.quantityMilli === 0 ? <span className="text-xs opacity-70">{s.offerNoQuantity}</span> : `${line.quantityMilli / 1000} ${line.unit ?? ''}`.trim()}
              </span>
            </li>
          ))}
        </ul>
      )}
      {missing.length > 0 && <p className="mt-2 text-xs opacity-70">{format(s.offerMissing, { what: missing.join(', ') })}</p>}
    </>
  )
}

export function Offered({
  request,
  onAgree,
  onDecline,
  onAgain,
}: {
  readonly request: RequestRecord
  readonly onAgree: () => void
  readonly onDecline: () => void
  readonly onAgain: (pages: readonly RequestPage[]) => void
}) {
  const { strings } = useCompany()
  const s = strings.requests
  const of = (state: string): RequestPage[] => request.pages.filter((page) => page.details?.state === state)
  const waiting = of('waiting')
  const unread = of('unread')
  const found = offeredOn(request)
  if (found === null && waiting.length === 0 && unread.length === 0 && of('none').length === 0) return null

  const [first] = unread
  const why = first?.details?.state === 'unread' ? first.details.why : ''
  const problem = s.offerProblems[why] ?? s.offerProblems['failed'] ?? ''
  // Somebody has done it by hand, or another page said it: nothing left to ask for.
  const enough = request.lineItems.length > 0
  return (
    <div className="mt-4 space-y-3">
      {waiting.length > 0 && (
        <div role="status" className="glass rounded-2xl p-3 text-sm">
          <p className="font-medium">{s.offerReading}</p>
          <div aria-hidden className="recessed relative mt-2 h-1.5 overflow-hidden rounded-full">
            <Moving />
          </div>
        </div>
      )}
      {found !== null && (
        <section aria-label={s.offerTitle} className="glass rounded-2xl p-3">
          <h2 className="text-sm font-semibold">{s.offerTitle}</h2>
          <p className="text-xs opacity-70">{s.offerWhat}</p>
          <Found found={found} />
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={onAgree} className={MAIN}>
              {s.offerUse}
            </button>
            <button type="button" onClick={onDecline} className={OTHER}>
              {s.offerLeave}
            </button>
          </div>
        </section>
      )}
      {found === null && waiting.length === 0 && unread.length === 0 && !enough && <p className="text-xs">{s.offerNone}</p>}
      {unread.length > 0 && waiting.length === 0 && !enough && (
        <div className="text-xs">
          <p>{format(problem, { time: backAt(new Date()), count: unread.length })}</p>
          {!LASTING.includes(why) && (
            <button type="button" onClick={() => onAgain(unread)} className="min-h-tap font-semibold text-brand-ink underline">
              {s.offerAgain}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
