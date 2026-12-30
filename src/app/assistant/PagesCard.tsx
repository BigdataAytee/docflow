/** A request or a purchase order in the chat: the very pages that came, and the file itself (owner, 29 Dec 2026). */
import { Fragment, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { format } from '../../domain/locale/data/strings'
import { isOrder, together } from '../../domain/requests/order'
import { QUANTITY_SCALE } from '../../domain/documents/types'
import { titleOf } from '../../domain/requests/title'
import type { PageFile, RequestPage, RequestRecord } from '../../domain/requests/types'
import { PageViewer } from '../../features/requests/PageViewer'
import { itemsOf, offeredOn } from '../../features/requests/details'
import { fullPage } from '../../features/requests/preview'
import { SheetPage, Table, isSheet } from '../../features/requests/SheetTable'
import { useCompany } from '../context'
import { usePictures } from '../intake/pictures'
import { saveOriginal } from '../originalFile'
import { requestPath } from '../paths'
import { useAppData } from '../store'

const OTHER = 'raised tap-scale min-h-tap rounded-full bg-surface px-5 text-sm font-semibold'
/** The rest are a tap away: each is a whole page to fetch. */
const FIRST = 3

const SheetBox = ({ page }: { readonly page: RequestPage }) => (
  <div className="-mx-3">
    <SheetPage page={page} />
  </div>
)

function Items({ request }: { readonly request: RequestRecord }) {
  const { strings } = useCompany()
  const { assistant: s, items: words } = strings
  const lines = itemsOf(request)
  // Some are written with their number in front, which is in its own column here.
  const isNumbered = lines.length > 1 && lines.every(({ description }, at) => description.startsWith(`${at + 1} `))
  const rows = lines.map((line, at) => [String(at + 1), line.itemNumber ?? '', isNumbered ? line.description.slice(String(at + 1).length + 1) : line.description, line.quantityMilli === 0 ? '' : String(line.quantityMilli / QUANTITY_SCALE), line.unit ?? ''])
  // A column nobody filled in is only in the way.
  const kept = [0, 1, 2, 3, 4].filter((column) => rows.some((row) => row[column] !== ''))
  const heads = [s.tableNo, s.tablePart, words.description, words.quantity, words.unit]
  return <Table label={s.inTable} heads={kept.map((column) => heads[column] ?? '')} rows={rows.map((row) => kept.map((column) => ({ text: row[column] ?? '', at: 0 })))} />
}

/** Who, by when and where to: only what is known. */
function Facts({ request }: { readonly request: RequestRecord }) {
  const { strings, showDate } = useCompany()
  const { customers } = useAppData()
  const { requests: words } = strings
  const offered = offeredOn(request)
  const deadline = request.deadlineAt ?? offered?.deadlineAt
  const facts = [
    [words.buyer, customers.find(({ id }) => id === request.customerId)?.name ?? request.buyerName ?? offered?.buyerName],
    [words.reference, request.buyerReference ?? offered?.buyerReference],
    [words.deadline, deadline === undefined ? offered?.deadlineSaid : showDate(deadline)],
    [words.delivery, request.deliveryLocation ?? offered?.deliveryLocation],
  ].filter(([, said]) => said !== undefined && said !== '')
  return facts.length === 0 ? null : (
    <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[13px]">
      {facts.map(([label, said]) => (
        <Fragment key={label}>
          <dt className="opacity-70">{label}</dt>
          <dd className="font-medium [overflow-wrap:anywhere]">{said}</dd>
        </Fragment>
      ))}
    </dl>
  )
}

export function PagesCard({ requestId, table = false }: { readonly requestId: string; /** What is on it, as a table and not as it came. */ readonly table?: boolean }) {
  const { strings, repositories } = useCompany()
  const request = together(useAppData()).find(({ id }) => id === requestId)
  const imageOf = usePictures()
  const navigate = useNavigate()
  const [open, setOpen] = useState<number | null>(null)
  const [isLost, setLost] = useState(false)
  const { assistant: s, requests: words } = strings
  if (request === undefined) return <p className="text-sm">{s.gone}</p>

  const title = titleOf(request)
  const pageAt = (index: number) => {
    const page = request.pages[index]
    return page === undefined ? undefined : fullPage(page, imageOf, words.pageMissing, words.fileUnnamed)
  }
  const files = [...new Map(request.pages.flatMap(({ file }): [string, PageFile][] => (file?.assetId === undefined ? [] : [[file.assetId, file]]))).values()]
  // A sheet is the fuller of the two: it is what they sent.
  const sheets = request.pages.filter(isSheet)
  const isTable = table && (sheets.length > 0 || itemsOf(request).length > 0)
  const more = isTable ? 0 : request.pages.length - FIRST
  return (
    <>
      <p className="text-sm font-semibold">{format(isOrder(request) ? s.orderIs : s.requestIs, { number: title })}</p>
      {isTable && <Facts request={request} />}
      <div className="mt-2 space-y-2">
        {isTable && sheets.map((page) => <SheetBox key={page.id} page={page} />)}
        {isTable && sheets.length === 0 && <Items request={request} />}
        {!isTable && request.pages.slice(0, FIRST).map((page, index) => {
          if (isSheet(page)) return <SheetBox key={page.id} page={page} />
          const shown = pageAt(index)
          return (
            <button key={page.id} type="button" onClick={() => setOpen(index)} aria-label={`${title}: ${format(words.pageAlt, { n: String(index + 1) })}`} className="block w-full overflow-hidden rounded-xl border border-edge/10 bg-surface text-start">
              {shown?.kind === 'image' ? (
                // The small copy behind it, or it is a white sheet for as long as a phone takes to unpack the large one.
                <img src={shown.src} alt="" decoding="async" className="w-full bg-cover bg-top" style={page.thumb === undefined ? undefined : { backgroundImage: `url("${page.thumb}")` }} />
              ) : (
                <span className="block max-h-80 overflow-hidden whitespace-pre-wrap p-3 text-[13px] [overflow-wrap:anywhere]">{shown?.text}</span>
              )}
            </button>
          )
        })}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {more > 0 && (
          <button type="button" onClick={() => setOpen(FIRST)} className={OTHER}>
            {format(s.morePages, { count: String(more) })}
          </button>
        )}
        {files.map((file) => (
          <button key={file.assetId} type="button" onClick={() => void saveOriginal(repositories, file, title).then((isSaved) => setLost(!isSaved), () => setLost(true))} className={`${OTHER} max-w-full truncate`}>
            {file.type === 'application/pdf' ? strings.share.download : format(words.fileSave, { name: file.name === '' ? words.fileUnnamed : file.name })}
          </button>
        ))}
        <button type="button" onClick={() => navigate(requestPath(request.id))} className={OTHER}>
          {s.open}
        </button>
      </div>
      {isLost && (
        <p role="alert" className="mt-2 text-[13px] font-medium text-status-bad">
          {words.pageMissing}
        </p>
      )}
      {open !== null && <PageViewer count={request.pages.length} start={open} pageAt={pageAt} title={title} onClose={() => setOpen(null)} />}
    </>
  )
}
