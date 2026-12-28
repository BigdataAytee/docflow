/**
 * Sikky's paper: the artwork, the letter's opening and the ruled-out table.
 * `DocumentPage` draws the figures, the payment details and the signature
 * under it, the same as on every other design.
 */
import type { PageModel, TableRow } from '../compose'
import { calendarDate } from '../../domain/locale/dates'
import { SPINE } from '../templates'
import FACE from './serif.woff2?inline'
import { LETTERS, SIKKY_ART } from './sikky-art'
import { HEADINGS, PRINTED, SALUTATION, SUBJECT, letterDay } from './sikky'

/**
 * The letter's own type. No phone has Times New Roman, and a file fetched
 * from beside the app could not be drawn into a PDF, so it is in the page.
 */
export const LETTER_FACE = 'DocFlow Letter'
const RULE = `@font-face{font-family:"${LETTER_FACE}";src:url("${FACE}") format("woff2")}`

/** The column and the letterhead, right across the paper. */
export function LetterheadArt() {
  return (
    <>
      {/* As it is: escaped, its quotation marks would not be CSS. */}
      <style dangerouslySetInnerHTML={{ __html: RULE }} />
      <span
        data-spine
        aria-hidden="true"
        className="pointer-events-none absolute"
        style={{ left: '4.35%', top: '2.2%', bottom: '10%', width: '10.4%', backgroundColor: SPINE }}
      />
      <svg data-letterhead aria-hidden="true" viewBox="0 0 612 200" className="pointer-events-none absolute left-0 top-0 block w-full">
        {SIKKY_ART.map(({ fill, stroke, width, d, letters }, at) =>
          letters === undefined ? (
            <path key={at} d={d} fill={fill ?? 'none'} stroke={stroke} strokeWidth={width} />
          ) : (
            <g key={at} fill={fill}>
              {letters.map(([letter, x, y], place) => (
                <path key={place} d={LETTERS[letter]} transform={`translate(${x} ${y})`} />
              ))}
            </g>
          ),
        )}
      </svg>
    </>
  )
}

/** A gap that closes up before anything is pushed off the paper. */
const Gap = ({ most, least }: { most: number; least: number }) => (
  <div aria-hidden="true" style={{ flex: `0 1 ${most}px`, minHeight: least }} />
)

export function LetterTop({ model, first }: { model: PageModel; first: boolean }) {
  const on = calendarDate(model.issuedOn)
  const day = on === null ? null : letterDay(on)
  const title = `${model.title}${model.type === 'quotation' && model.language === 'en' ? ` ${SUBJECT}` : ''}`.toUpperCase()
  return (
    <>
      {/* In the artwork as shapes, and here as words. */}
      <div className="absolute start-[24%] top-[60px] w-[600px] text-[9px] leading-tight opacity-0">
        {PRINTED.map((line) => <p key={line}>{line}</p>)}
      </div>
      <div className="flex shrink-0 justify-between gap-[24px]">
        <div className="min-w-0">
          {day !== null && (
            <p className="text-[15px]" data-dates>
              {day.day}
              <sup className="text-[9px]">{day.raised}</sup> {day.rest}
            </p>
          )}
          {first && <p data-addressed className="mt-[14px] whitespace-pre-line break-words text-[17.5px] leading-[21px]">{model.party.to ?? model.party.name}</p>}
        </div>
        <div className="shrink-0 text-end text-[15px] leading-[21px]">
          <p className="tabular-nums">{model.reference}</p>
          {model.replacesLine !== null && <p>{model.replacesLine}</p>}
          {model.dates.slice(1).map(({ label, value }) => (
            <p key={label} className="tabular-nums">{label}: {value}</p>
          ))}
        </div>
      </div>
      {first && model.type !== 'waybill' && (
        <>
          <Gap most={56} least={12} />
          <p className="shrink-0 text-[17.5px]">{SALUTATION}</p>
        </>
      )}
      <Gap most={26} least={10} />
      <h2 className="shrink-0 pe-[6%] text-center text-[18px]">{title}</h2>
      <Gap most={28} least={8} />
    </>
  )
}

export function LetterTable({ model, rows, amount }: { model: PageModel; rows: readonly TableRow[]; amount: (minor: number) => string }) {
  const priced = model.columns.some((column) => column.key === 'amount')
  const goods = model.rows.filter((row) => row.part === undefined)
  // Its first and last columns stand on the margins, with everything above and below them.
  const cell = 'px-[6px] py-[4px] align-top first:ps-0 last:pe-0'
  const right = `${cell} whitespace-nowrap text-right tabular-nums`
  return (
    <table className="w-full shrink-0 border-collapse text-[15px] leading-[20px]">
      <thead>
        <tr className="text-[15.5px]">
          <th className={`${cell} w-[44px] text-left font-normal`}>{HEADINGS.number}</th>
          <th className={`${cell} w-[70px] text-left font-normal`}>{HEADINGS.quantity}</th>
          <th className={`${cell} text-left font-normal`}>{HEADINGS.description}</th>
          {priced && <th className={`${right} font-normal`}>{HEADINGS.unitPrice}</th>}
          {priced && <th className={`${right} font-normal`}>{HEADINGS.amount}</th>}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, at) =>
          row.part === 'heading' ? (
            <tr key={at} data-following>
              <td colSpan={priced ? 5 : 3} className={`${cell} pt-[12px]`}>{row.description}</td>
            </tr>
          ) : (
            <tr key={at}>
              <td className={cell}>{row.part === undefined ? `${goods.indexOf(row) + 1}.` : ''}</td>
              <td className={`${cell} whitespace-nowrap`}>{[row.quantity, row.unit].filter(Boolean).join(' ')}</td>
              <td className={`${cell} break-words`}>
                {row.description}
                {row.imageUrl !== undefined && (
                  <img src={row.imageUrl} alt="" data-item-photo className="mt-[6px] block h-[135px] w-[180px] object-cover" />
                )}
              </td>
              {priced && <td className={right}>{row.unitPrice === undefined ? '' : amount(row.unitPrice.minor)}</td>}
              {priced && <td className={right}>{row.amount === undefined ? '' : amount(row.amount.minor)}</td>}
            </tr>
          ),
        )}
      </tbody>
    </table>
  )
}
