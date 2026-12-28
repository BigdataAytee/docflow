/**
 * Sikky's paper: the artwork, the letter's opening and the ruled-out table.
 * `DocumentPage` draws the figures, the payment details and the signature
 * under it, the same as on every other design.
 */
import type { PageModel } from '../compose'
import { type PrintPage, emptyRowsOf } from '../paginate'
import { amountInWords } from '../../domain/money/words'
import { calendarDate } from '../../domain/locale/dates'
import { SPINE } from '../templates'
import FACE from './serif.woff2?inline'
import { LETTERS, SIKKY_ART } from './sikky-art'
import { BESIDE, HEADINGS, PRINTED, SALUTATION, SIGNATURES, SUBJECT, SUMS, letterDay } from './sikky'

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
      <svg data-letterhead aria-hidden="true" viewBox="0 0 612 200" className="pointer-events-none absolute inset-x-0 top-0 block w-full">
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

const two = (n: number): string => String(n).padStart(2, '0')

/** The document's number, the buyer's order, the day and the tax number, as beside the address on their invoices. */
function Beside({ model }: { model: PageModel }) {
  const on = calendarDate(model.issuedOn)
  const { order, tin } = model.particulars
  const lines = [
    model.reference,
    ...(order === undefined ? [] : [`${BESIDE.order}: ${order}`]),
    ...(on === null ? [] : [`${BESIDE.date}: ${two(on.day)}/${two(on.month)}/${on.year}`]),
    ...(tin === undefined ? [] : [`${BESIDE.tin}: ${tin}`]),
    ...(model.replacesLine === null ? [] : [model.replacesLine]),
    ...model.dates.slice(1).map(({ label, value }) => `${label}: ${value}`),
  ]
  return (
    <div data-beside className="w-[40%] shrink-0 break-words text-[17px] leading-[22px]">
      {lines.map((line) => <p key={line}>{line}</p>)}
    </div>
  )
}

const Printed = () => (
  // In the artwork as shapes, and here as words.
  <div className="absolute start-[24%] top-[60px] w-[600px] text-[9px] leading-tight opacity-0">
    {PRINTED.map((line) => <p key={line}>{line}</p>)}
  </div>
)

export function LetterTop({ model, first }: { model: PageModel; first: boolean }) {
  return model.type === 'quotation' ? <Letter model={model} first={first} /> : <Bill model={model} first={first} />
}

/** An invoice, a receipt or a waybill: an invoice has its name above, a waybill below. */
function Bill({ model, first }: { model: PageModel; first: boolean }) {
  const title = <h2 className="shrink-0 pe-[6%] text-center text-[19px] font-bold">{model.title.toUpperCase()}</h2>
  const to = model.party.to ?? model.party.name
  return (
    <>
      <Printed />
      {model.type !== 'waybill' && <>{title}<Gap most={14} least={8} /></>}
      <div className="flex shrink-0 justify-between gap-[20px]">
        <p data-addressed className="min-w-0 whitespace-pre-line break-words text-[17px] leading-[22px]">
          {first ? `${model.type === 'waybill' ? 'To: ' : ''}${to}` : ''}
        </p>
        <Beside model={model} />
      </div>
      <Gap most={model.type === 'waybill' ? 36 : 18} least={10} />
      {model.type === 'waybill' && <>{title}<Gap most={26} least={8} /></>}
    </>
  )
}

function Letter({ model, first }: { model: PageModel; first: boolean }) {
  const on = calendarDate(model.issuedOn)
  const day = on === null ? null : letterDay(on)
  const title = `${model.title}${model.language === 'en' ? ` ${SUBJECT}` : ''}`.toUpperCase()
  return (
    <>
      <Printed />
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
      {first && (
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

/** What the goods come to, a row each, down the last two columns. */
function sumsOf(model: PageModel, amount: (minor: number) => string): (readonly [string, string])[] {
  const { totals, balanceStatement: rest } = model
  if (totals === null) return []
  const less = (minor: number): string => `−${amount(minor)}`
  return [
    [SUMS.total, amount(totals.subtotal.minor)],
    ...(totals.discount.minor === 0 ? [] : [[SUMS.discount, less(totals.discount.minor)] as const]),
    [SUMS.vat, amount(totals.tax.minor)],
    ...(totals.wht.minor === 0 ? [] : [[SUMS.wht, less(totals.wht.minor)] as const]),
    ...(rest === null ? [] : [[rest.billedLabel, amount(rest.billed.minor)] as const, ...rest.deductions.map((one) => [one.label, less(one.amount.minor)] as const)]),
    [rest?.dueLabel ?? SUMS.grand, amount((rest?.due ?? totals.payable).minor)],
  ]
}

export function LetterTable({ model, page, amount }: { model: PageModel; page: PrintPage; amount: (minor: number) => string }) {
  const priced = model.columns.some((column) => column.key === 'amount')
  // A bill is ruled, as theirs are; a quotation and a waybill are not.
  const ruled = priced && model.type !== 'quotation'
  const goods = model.rows.filter((row) => row.part === undefined)
  const sums = ruled && page.showsFooter ? sumsOf(model, amount) : []
  const blank = ruled && page.showsFooter ? emptyRowsOf(model, page.rows) : 0
  // Unruled, its first and last columns stand on the margins, with everything above and below them.
  const cell = ruled ? 'border border-current px-[6px] py-[2px] align-top' : 'px-[6px] py-[4px] align-top first:ps-0 last:pe-0'
  const right = `${cell} whitespace-nowrap text-end tabular-nums`
  const heading = model.type === 'quotation' ? 'font-normal' : 'font-bold'
  return (
    <table data-ruled={ruled || undefined} className={`w-full shrink-0 border-collapse leading-[20px] ${model.type === 'quotation' ? 'text-[15px]' : 'text-[16px]'}`}>
      <thead>
        <tr className={ruled ? '' : 'text-[15.5px]'}>
          <th className={`${cell} w-[44px] text-start ${heading}`}>{HEADINGS.number}</th>
          <th className={`${cell} w-[70px] text-start ${heading}`}>{HEADINGS.quantity}</th>
          <th className={`${cell} text-start ${heading}`}>{HEADINGS.description}</th>
          {priced && <th className={`${right} ${heading}`}>{HEADINGS.unitPrice}</th>}
          {priced && <th className={`${right} ${heading}`}>{HEADINGS.amount}</th>}
        </tr>
      </thead>
      <tbody>
        {page.rows.map((row, at) =>
          row.part === 'heading' ? (
            <tr key={at} data-following>
              <td colSpan={priced ? 5 : 3} className={`${cell} pt-[12px]`}>{row.description}</td>
            </tr>
          ) : (
            <tr key={at}>
              <td className={cell}>{row.part === undefined ? `${row.serial ?? goods.indexOf(row) + 1}.` : ''}</td>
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
        {Array.from({ length: blank }, (_, at) => (
          <tr key={`blank-${at}`} aria-hidden="true" className="h-[25px]">
            {[0, 1, 2, 3, 4].map((column) => <td key={column} className={cell} />)}
          </tr>
        ))}
        {sums.map(([label, value], at) => (
          <tr key={label} data-sum className={at === sums.length - 1 ? 'font-bold' : ''} data-total-row={at === sums.length - 1 || undefined}>
            {[0, 1, 2].map((column) => <td key={column} className={cell} />)}
            <td className={cell}>{label}</td>
            <td className={right}>{value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** What an invoice asks for, written out. */
export function LetterWords({ model }: { model: PageModel }) {
  if (model.type !== 'invoice' || model.totals === null || model.language !== 'en') return null
  const words = amountInWords(model.balanceStatement?.due ?? model.totals.payable)
  return words === null ? null : <p data-words className="mt-[12px] shrink-0 text-[16px] leading-[21px]">{SUMS.words}: {words}</p>
}

/** Who signs: the business on one side, and whoever it is for on the other. */
export function LetterSigned({ model }: { model: PageModel }) {
  const { signature, receivedBy } = model
  const sides = [
    { of: 'ours', caption: SIGNATURES.ours, mark: signature.imageUrl, under: [signature.signerName] },
    { of: 'theirs', caption: SIGNATURES.theirs, mark: receivedBy?.markUrl, under: [receivedBy?.name, receivedBy?.role, receivedBy?.signedOn] },
  ]
  return (
    <div data-signed className="flex shrink-0 items-start justify-between gap-[24px] pe-[2%] pt-[14px] text-[16px] leading-[20px]">
      {sides.map(({ of, caption, mark, under }) => (
        <div key={of} data-signs={of} className="w-[172px]">
          <div className="flex h-[36px] items-end">
            {mark !== undefined && <img src={mark} alt={caption} className="max-h-[36px] w-auto max-w-[160px] object-contain object-bottom" />}
          </div>
          <div className="border-t border-current" />
          <p className="mt-[5px]">{caption}</p>
          {under.filter((line) => line !== undefined && line !== '').map((line) => <p key={line} className="text-[13px] opacity-80">{line}</p>)}
        </div>
      ))}
    </div>
  )
}
