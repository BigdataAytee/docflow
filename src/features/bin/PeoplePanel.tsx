/**
 * Settings → People: who is in the business, and as what. An owner says; the
 * database holds to it whatever a screen shows (0045).
 */
import { useCallback, useEffect, useState } from 'react'

import { useCompany } from '../../app/context'
import { useAppData } from '../../app/store'
import type { PeopleRepository, Person, Role } from '../../data/repositories'
import { format } from '../../domain/locale/data/strings'
import { ConfirmSheet, EmptyState, SkeletonList } from '../../ui'

interface Everybody {
  readonly here: readonly Person[]
  readonly asked: readonly string[]
}

export function PeoplePanel({ people }: { readonly people: PeopleRepository }) {
  const { companyId, strings } = useCompany()
  const { isOwner } = useAppData()
  const [all, setAll] = useState<Everybody | 'lost' | null>(null)
  const [changing, setChanging] = useState<{ readonly person: Person; readonly to: Role } | null>(null)
  const [email, setEmail] = useState('')
  const [problem, setProblem] = useState(false)
  const p = strings.people

  const look = useCallback(async () => {
    try {
      const [here, asked] = await Promise.all([people.list(companyId), people.asked(companyId)])
      setAll({ here, asked })
    } catch (cause) {
      console.warn('Could not read the people:', cause)
      setAll((held) => held ?? 'lost')
    }
  }, [people, companyId])
  useEffect(() => void look(), [look])

  const change = (work: Promise<void>, after?: () => void): void => {
    setProblem(false)
    work.then(after, (cause: unknown) => {
      console.warn('Not changed:', cause)
      setProblem(true)
    }).finally(() => void look())
  }
  const key = (what: string) => ({ idempotencyKey: `${what}:${crypto.randomUUID()}` })
  const wanted = email.trim()
  const pill = 'tap-scale min-h-tap shrink-0 rounded-full px-3 text-xs font-semibold'

  return (
    <section className="space-y-4 px-4 py-4">
      <header>
        <h1 className="text-lg font-bold">{p.title}</h1>
        <p className="mt-0.5 text-xs leading-relaxed opacity-70">{p.explain}</p>
      </header>
      {problem && <p role="alert" className="text-sm font-medium text-status-bad">{p.failed}</p>}
      {all === null && <SkeletonList rows={2} label={strings.common.loading} />}
      {all === 'lost' && <EmptyState title={format(strings.unavailable.title, { what: strings.people.title })} body={strings.bin.notYet} />}
      {all !== null && all !== 'lost' && (
        <>
          <ul className="glass-solid divide-y divide-ink/10 overflow-hidden rounded-2xl">
            {all.here.map((person) => {
              const to: Role = person.role === 'owner' ? 'staff' : 'owner'
              const words = to === 'owner' ? p.makeOwner : p.makeStaff
              // There is always an owner, and nobody takes it off themselves by accident.
              const canChange = isOwner && !person.isMe
              return (
                <li key={person.id} className="flex items-center gap-3 p-3">
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-sm font-medium">
                      {person.name}
                      {person.isMe && ` (${p.you})`}
                    </span>
                    <span className="block text-xs opacity-70">{person.role === 'owner' ? p.owner : p.staff}</span>
                  </span>
                  {canChange && (
                    <button type="button" onClick={() => setChanging({ person, to })} aria-label={`${words}: ${person.name}`} className={`${pill} bg-brand-tint text-brand-ink`}>
                      {words}
                    </button>
                  )}
                </li>
              )
            })}
            {all.asked.map((each) => (
              <li key={each} className="flex items-center gap-3 p-3">
                <span className="min-w-0 flex-1">
                  <span className="block break-words text-sm font-medium">{each}</span>
                  <span className="block text-xs opacity-70">{p.waiting}</span>
                </span>
                {isOwner && (
                  <button type="button" onClick={() => change(people.ask(each, false, key('people.ask')))} aria-label={`${p.takeOff}: ${each}`} className={`${pill} text-status-bad`}>
                    {p.takeOff}
                  </button>
                )}
              </li>
            ))}
          </ul>
          {isOwner ? (
            <form
              className="space-y-2"
              onSubmit={(event) => {
                event.preventDefault()
                if (!wanted.includes('@')) return
                change(people.ask(wanted, true, key('people.ask')), () => setEmail(''))
              }}
            >
              <label className="block">
                <span className="mb-1 block text-xs font-medium opacity-70">{p.email}</span>
                <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="off" className="sunken min-h-tap w-full rounded-lg px-3 text-sm" />
              </label>
              <p className="text-xs leading-relaxed opacity-70">{p.addHow}</p>
              <button type="submit" disabled={!wanted.includes('@')} className="raised tap-scale min-h-tap w-full rounded-full bg-gradient-to-b from-brand-light to-brand text-sm font-semibold text-white disabled:opacity-70">
                {p.add}
              </button>
            </form>
          ) : (
            <p className="text-xs opacity-70">{p.staffNote}</p>
          )}
        </>
      )}
      {changing !== null && (
        <ConfirmSheet
          title={format(p.changeAsk, { action: changing.to === 'owner' ? p.makeOwner : p.makeStaff, name: changing.person.name })}
          why={changing.to === 'owner' ? p.ownerWhy : p.staffWhy}
          action={changing.to === 'owner' ? p.makeOwner : p.makeStaff}
          onConfirm={() => {
            change(people.setRole(changing.person.id, changing.to, key('people.role')))
            setChanging(null)
          }}
          onCancel={() => setChanging(null)}
        />
      )}
    </section>
  )
}
