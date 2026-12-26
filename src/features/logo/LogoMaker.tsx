/**
 * Settings → Company & logo → Create a logo (§O).
 *
 * Two questions, four ideas at a time, and every idea so far stays on the
 * screen. Worked out and drawn on the device, so it needs no connection.
 */
import { type ReactNode, useEffect, useState } from 'react'

import { useCompany } from '../../app/context'
import { format } from '../../domain/locale/data/strings'
import { saveFile } from '../../share/save'
import { Sheet, SheetHead, Skeleton } from '../../ui'
import { type Idea, type LogoProject, createProject, moreIdeas } from './engine'
import { keepProject, keptProject } from './kept'
import { paintIdea } from './paint'

export interface LogoMakerProps {
  readonly businessName: string
  /** The brand colour, which the mark is drawn in. */
  readonly ink: string
  /** What it looks like on a page of theirs. */
  readonly onPaper: (dataUrl: string) => ReactNode
  readonly onUse: (dataUrl: string) => void | Promise<void>
  readonly onClose: () => void
  readonly paint?: typeof paintIdea
}

const bytesOf = (dataUrl: string): Uint8Array => Uint8Array.from(atob(dataUrl.slice(dataUrl.indexOf(',') + 1)), (letter) => letter.charCodeAt(0))

export function LogoMaker({ businessName, ink, onPaper, onUse, onClose, paint = paintIdea }: LogoMakerProps) {
  const { strings } = useCompany()
  const s = strings.logo
  const [project, setProject] = useState<LogoProject | null>(keptProject)
  const [name, setName] = useState(project?.name ?? businessName)
  const [description, setDescription] = useState(project?.description ?? '')
  const [painted, setPainted] = useState<Readonly<Record<string, string>>>({})
  const [chosen, setChosen] = useState<Idea | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState(false)

  const keyOf = (idea: Idea): string => [project?.name, idea.layout, idea.id].join('|')
  const waiting = project?.ideas.find((idea) => painted[keyOf(idea)] === undefined)
  useEffect(() => {
    if (project === null || waiting === undefined || problem) return
    let here = true
    // One after another, each shown as it is done, and none drawn twice.
    paint(waiting, project.name, project.meaning.initials, ink).then(
      (url) => here && setPainted((sofar) => ({ ...sofar, [keyOf(waiting)]: url })),
      () => here && setProblem(true),
    )
    return () => {
      here = false
    }
  })

  const show = (next: LogoProject): void => {
    setProblem(false)
    setProject(next)
    keepProject(next)
  }
  const fresh = project === null || project.name !== name.trim() || project.description !== description.trim()
  const ready = name.trim() !== '' && description.trim() !== ''
  const picture = chosen === null ? undefined : painted[keyOf(chosen)]

  return (
    <Sheet label={s.title} onDismiss={onClose}>
      <SheetHead title={s.title} close={strings.common.cancel} onClose={onClose} />
      {chosen !== null && picture !== undefined ? (
        <>
          <div className="mt-3 flex items-center gap-3">
            {/* The holder at the top of Home, as big as it is there. */}
            <span className="grid h-[38px] w-[38px] shrink-0 place-items-center overflow-hidden rounded-xl bg-on-accent p-[3px] shadow">
              <img src={picture} alt="" className="h-8 w-8 object-contain" />
            </span>
            <span className="text-xs opacity-70">{s.onHome}</span>
          </div>
          <div className="glass-solid mt-3 overflow-hidden rounded-2xl p-2.5" aria-hidden>
            {onPaper(picture)}
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setBusy(true)
              setProblem(false)
              void Promise.resolve(onUse(picture))
                .then(onClose, () => setProblem(true))
                .finally(() => setBusy(false))
            }}
            className="raised tap-scale mt-4 min-h-tap w-full rounded-full bg-gradient-to-b from-brand-light to-brand px-4 text-sm font-semibold text-white"
          >
            {s.use}
          </button>
          <div className="mt-1 flex justify-between gap-2">
            <button type="button" onClick={() => setChosen(null)} className="min-h-tap px-2 text-xs font-semibold text-brand-ink">
              {s.back}
            </button>
            <button
              type="button"
              onClick={() => saveFile({ name: `${s.fileName}.png`, mimeType: 'image/png', bytes: bytesOf(picture) })}
              className="min-h-tap px-2 text-xs font-semibold text-brand-ink"
            >
              {s.save}
            </button>
          </div>
          <p className="mt-1 text-xs opacity-70">{s.notUnique}</p>
        </>
      ) : (
        <>
          <label className="mt-3 block text-xs font-medium">
            {strings.settings.businessName}
            <input value={name} maxLength={60} onChange={(event) => setName(event.target.value)} className="recessed mt-1 min-h-tap w-full rounded-lg px-3 text-sm" />
          </label>
          <label className="mt-2 block text-xs font-medium">
            {s.what}
            <textarea
              value={description}
              maxLength={300}
              rows={2}
              placeholder={s.whatHint}
              onChange={(event) => setDescription(event.target.value)}
              className="recessed mt-1 w-full rounded-lg px-3 py-2 text-sm"
            />
          </label>
          {fresh && (
            <button
              type="button"
              disabled={!ready}
              onClick={() => show(moreIdeas(createProject(name.trim(), description.trim())).project)}
              className="raised tap-scale mt-3 min-h-tap w-full rounded-full bg-gradient-to-b from-brand-light to-brand px-4 text-sm font-semibold text-white disabled:opacity-70"
            >
              {s.generate}
            </button>
          )}
          {!fresh && project !== null && (
            <>
              <ul className="mt-3 grid grid-cols-2 gap-2">
                {project.ideas.map((idea, at) => (
                  <li key={idea.id}>
                    <button
                      type="button"
                      disabled={painted[keyOf(idea)] === undefined}
                      onClick={() => setChosen(idea)}
                      aria-label={format(s.idea, { number: String(at + 1) })}
                      className="tap-scale grid h-28 w-full place-items-center rounded-2xl border border-edge/10 bg-on-accent p-3"
                    >
                      {painted[keyOf(idea)] === undefined ? (
                        <Skeleton className="h-16 w-16 rounded-xl" />
                      ) : (
                        <img src={painted[keyOf(idea)]} alt="" className="max-h-20 max-w-full object-contain" />
                      )}
                    </button>
                  </li>
                ))}
              </ul>
              {project.remaining > 0 ? (
                <button type="button" onClick={() => show(moreIdeas(project).project)} className="glass-pill tap-scale mt-3 min-h-tap w-full rounded-full px-4 text-sm font-semibold text-brand-ink">
                  {s.more}
                </button>
              ) : (
                <p className="mt-3 text-center text-xs opacity-70">{s.noMore}</p>
              )}
            </>
          )}
        </>
      )}
      {problem && (
        <p role="alert" className="mt-3 text-xs font-medium text-status-bad">
          {s.failed}
        </p>
      )}
    </Sheet>
  )
}
