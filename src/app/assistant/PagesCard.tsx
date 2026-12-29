/** A request or a purchase order in the chat: the very pages that came, and the file itself (owner, 29 Dec 2026). */
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { format } from '../../domain/locale/data/strings'
import { isOrder, together } from '../../domain/requests/order'
import { titleOf } from '../../domain/requests/title'
import type { PageFile } from '../../domain/requests/types'
import { PageViewer } from '../../features/requests/PageViewer'
import { fullPage } from '../../features/requests/preview'
import { useCompany } from '../context'
import { usePictures } from '../intake/pictures'
import { saveOriginal } from '../originalFile'
import { requestPath } from '../paths'
import { useAppData } from '../store'

const OTHER = 'raised tap-scale min-h-tap rounded-full bg-surface px-5 text-sm font-semibold'
/** The rest are a tap away: each is a whole page to fetch. */
const FIRST = 3

export function PagesCard({ requestId }: { readonly requestId: string }) {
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
  const more = request.pages.length - FIRST
  return (
    <>
      <p className="text-sm font-semibold">{format(isOrder(request) ? s.orderIs : s.requestIs, { number: title })}</p>
      <div className="mt-2 space-y-2">
        {request.pages.slice(0, FIRST).map((page, index) => {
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
