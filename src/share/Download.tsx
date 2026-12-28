/**
 * DOWNLOAD PDF, the same act on a document's own page and in the chat (owner,
 * 28 Dec 2026). It says that it is being made, and then where it went.
 */
import { useRef, useState } from 'react'

import { useCompany } from '../app/context'
import { format } from '../domain/locale/data/strings'
import type { SharedFile } from './port'
import { saveFile } from './save'

type State = 'making' | 'failed' | { readonly saved: string }
export interface Download {
  readonly state: State | null
  readonly start: (makeFile: () => Promise<SharedFile>) => void
}

export function useDownload(): Download {
  const [state, setState] = useState<State | null>(null)
  const busy = useRef(false)
  const start = (makeFile: () => Promise<SharedFile>): void => {
    if (busy.current) return
    busy.current = true
    setState('making')
    makeFile()
      .then((file) => setState(saveFile(file) ? { saved: file.name } : 'failed'))
      .catch((cause: unknown) => {
        console.warn('The PDF was not made:', cause)
        setState('failed')
      })
      .finally(() => {
        busy.current = false
      })
  }
  return { state, start }
}

export function DownloadNote({ state }: Pick<Download, 'state'>) {
  const { strings } = useCompany()
  if (state === null) return null
  return (
    <p role={state === 'failed' ? 'alert' : 'status'} className={`mt-2 w-full text-[13px] ${state === 'failed' ? 'font-medium text-status-bad' : 'opacity-70'}`}>
      {state === 'making' ? strings.share.fileMaking : state === 'failed' ? strings.share.downloadFailed : format(strings.share.savedPdf, { file: state.saved })}
    </p>
  )
}
