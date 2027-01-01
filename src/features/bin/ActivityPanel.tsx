/**
 * Settings → Activity: every deletion, cancellation and restore. Read only, for
 * everybody: nothing here or anywhere writes over a line of it.
 */
import { useEffect, useMemo, useState } from 'react'

import { useCompany } from '../../app/context'
import type { ActivityEntry } from '../../data/repositories'
import { localDay } from '../../domain/dates/calendar'
import { format } from '../../domain/locale/data/strings'
import { EmptyState, SkeletonList, useDrawn } from '../../ui'
import { whatWasDone } from './words'

const timeOf = (at: string): string => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

export function ActivityPanel() {
  const { companyId, repositories, profile, showDate, strings } = useCompany()
  const [entries, setEntries] = useState<readonly ActivityEntry[] | 'lost' | null>(null)
  const [query, setQuery] = useState('')
  const [person, setPerson] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const a = strings.activity

  useEffect(() => {
    let isHere = true
    repositories.bin.activity(companyId).then((found) => isHere && setEntries(found), () => isHere && setEntries('lost'))
    return () => void (isHere = false)
  }, [repositories, companyId])

  const lines = useMemo(
    () => (Array.isArray(entries) ? (entries as readonly ActivityEntry[]) : []).map((entry) => ({ entry, day: localDay(entry.at), words: whatWasDone(strings, profile, entry) })),
    [entries, strings, profile],
  )
  const people = [...new Set(lines.flatMap(({ entry }) => entry.by ?? []))].sort()
  const q = query.trim().toLocaleLowerCase()
  const shown = lines.filter(
    ({ entry, day, words }) =>
      (person === '' || entry.by === person) && (from === '' || day >= from) && (to === '' || day <= to) &&
      (q === '' || `${words} ${entry.reason ?? ''} ${entry.by ?? ''}`.toLocaleLowerCase().includes(q)),
  )
  const drawn = useDrawn(shown.length, 'activity', `${q}|${person}|${from}|${to}`)
  const box = 'sunken min-h-tap w-full rounded-lg px-3 text-sm'

  return (
    <section className="space-y-4 px-4 py-4">
      <header>
        <h1 className="text-lg font-bold">{a.title}</h1>
        <p className="mt-0.5 text-xs leading-relaxed opacity-70">{a.explain}</p>
      </header>
      {entries === null && <SkeletonList rows={4} label={strings.common.loading} />}
      {entries === 'lost' && <EmptyState title={format(strings.unavailable.title, { what: strings.activity.title })} body={strings.bin.notYet} />}
      {Array.isArray(entries) && lines.length === 0 && <EmptyState title={a.empty} body={a.emptyBody} />}
      {lines.length > 0 && (
        <>
          <div className="space-y-2">
            <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={a.search} aria-label={a.search} className={box} />
            {people.length > 1 && (
              <select value={person} onChange={(event) => setPerson(event.target.value)} aria-label={a.person} className={box}>
                <option value="">{a.everyone}</option>
                {people.map((name) => <option key={name}>{name}</option>)}
              </select>
            )}
            <div className="grid grid-cols-2 gap-2">
              {([[a.from, from, setFrom], [a.to, to, setTo]] as const).map(([label, value, set]) => (
                <label key={label} className="block min-w-0">
                  <span className="mb-1 block text-xs font-medium opacity-70">{label}</span>
                  <input type="date" value={value} onChange={(event) => set(event.target.value)} className={box} />
                </label>
              ))}
            </div>
          </div>
          {shown.length === 0 ? (
            <p className="py-6 text-center text-sm opacity-70">{a.noMatch}</p>
          ) : (
            <ul className="glass-solid divide-y divide-ink/10 overflow-hidden rounded-2xl">
              {shown.slice(0, drawn.count).map(({ entry, day, words }) => (
                <li key={entry.id} className="p-3">
                  <span className="block break-words text-sm font-medium">{words}</span>
                  {entry.reason !== undefined && <span className="mt-0.5 block break-words text-xs">{format(a.reason, { reason: entry.reason })}</span>}
                  <span className="mt-0.5 block text-xs opacity-70">
                    {showDate(day)}, {timeOf(entry.at)}
                    {entry.by !== undefined && ` · ${entry.by}`}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div ref={drawn.end} />
        </>
      )}
    </section>
  )
}
