/**
 * ONE PART THAT DID NOT LOAD COSTS THAT PART, AND NOTHING ELSE.
 *
 * A table that was not in the database yet took the whole app down with it:
 * no invoices, because the enquiries could not be listed. So what a screen
 * stands on is said here, and what is missing is said in its own place, never
 * drawn as nothing: "Settled" over payments nobody could read is a lie about
 * money.
 */
import { Component, type ReactNode, useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'

import { format } from '../domain/locale/data/strings'
import { EmptyState, SkeletonList } from '../ui'
import { useCompany } from './context'
import { useStillReading } from './nearby'
import { HOME } from './paths'
import { type AppData, type Part, useAppData } from './store'

export const lacking = ({ missing }: Pick<AppData, 'missing'>, parts: readonly Part[]): readonly Part[] =>
  parts.filter((part) => missing.includes(part))

/** What was paid, or null when it cannot be told. Never an empty list for the second. */
export const paymentsKnown = (data: Pick<AppData, 'missing' | 'payments'>): AppData['payments'] | null =>
  lacking(data, ['payments', 'creditNotes']).length > 0 ? null : data.payments

function useWords(parts: readonly Part[]): string {
  const { strings } = useCompany()
  return parts.map((part) => strings.unavailable.parts[part]).join(', ')
}

export function TryAgain() {
  const { strings } = useCompany()
  const { actions } = useAppData()
  const [trying, setTrying] = useState(false)
  return (
    <button
      type="button"
      disabled={trying}
      onClick={() => {
        setTrying(true)
        void actions.reload().finally(() => setTrying(false))
      }}
      className="min-h-tap shrink-0 rounded-full bg-brand px-5 text-sm font-semibold text-white disabled:opacity-70"
    >
      {trying ? strings.common.loading : strings.common.retry}
    </button>
  )
}

/** Not in the records: somewhere else then, but only once the account has said so too. */
export function NotHere({ to, children }: { readonly to?: string; readonly children?: ReactNode }) {
  const { strings } = useCompany()
  if (useStillReading()) return <SkeletonList rows={4} label={strings.common.loading} />
  return to === undefined ? children : <Navigate to={to} replace />
}

/** In place of what could not be loaded. */
export function Unavailable({ parts, home = true }: { readonly parts: readonly Part[]; readonly home?: boolean }) {
  const { strings } = useCompany()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  return (
    <div role="status" className="px-4 py-6">
      <EmptyState
        title={format(strings.unavailable.title, { what: useWords(parts) })}
        body={strings.unavailable.body}
        action={
          <span className="flex flex-wrap justify-center gap-2">
            <TryAgain />
            {home && pathname !== HOME && (
              <button type="button" onClick={() => navigate(HOME)} className="min-h-tap rounded-full px-5 text-sm font-semibold">
                {strings.nav.goHome}
              </button>
            )}
          </span>
        }
      />
    </div>
  )
}

/** Above a screen that is right as far as it goes. */
export function PartlyUnavailable({ parts }: { readonly parts: readonly Part[] }) {
  const { strings } = useCompany()
  const what = useWords(parts)
  if (parts.length === 0) return null
  return (
    <div role="status" className="mx-3.5 mt-3 flex flex-wrap items-center gap-3 rounded-xl bg-status-warn-tint px-3 py-2 text-xs text-status-warn">
      <span className="min-w-[10rem] flex-1">{format(strings.unavailable.partly, { what })}</span>
      <TryAgain />
    </div>
  )
}

/** `on`: without these there is no screen. `also`: without these it says so and carries on. */
export function Relies({ on, also = [], children }: { readonly on: readonly Part[]; readonly also?: readonly Part[]; readonly children: ReactNode }) {
  const data = useAppData()
  const lost = lacking(data, on)
  if (lost.length > 0) return <Unavailable parts={lost} />
  return (
    <>
      <PartlyUnavailable parts={lacking(data, also)} />
      {children}
    </>
  )
}

interface GuardProps {
  readonly where: string
  readonly instead: ReactNode
  readonly children: ReactNode
}

/** A screen that breaks while it is being drawn leaves the menu, and every other screen. */
class Guard extends Component<GuardProps, { readonly broken: string | null }> {
  override state = { broken: null }
  static getDerivedStateFromProps({ where }: GuardProps, { broken }: { broken: string | null }) {
    return broken !== null && broken !== where && broken !== '' ? { broken: null } : null
  }
  static getDerivedStateFromError() {
    return { broken: '' }
  }
  override componentDidCatch(cause: unknown) {
    console.warn('A screen could not be drawn:', cause)
    this.setState({ broken: this.props.where })
  }
  override render() {
    return this.state.broken === null ? this.props.children : this.props.instead
  }
}

export function ScreenGuard({ children }: { readonly children: ReactNode }) {
  const { strings } = useCompany()
  const { pathname } = useLocation()
  return (
    <Guard
      where={pathname}
      instead={
        <div role="alert" className="px-4 py-10">
          <EmptyState
            title={strings.unavailable.broken}
            body={strings.unavailable.body}
            action={
              <button type="button" onClick={() => globalThis.location.reload()} className="min-h-tap rounded-full bg-brand px-5 text-sm font-semibold text-white">
                {strings.common.retry}
              </button>
            }
          />
        </div>
      }
    >
      {children}
    </Guard>
  )
}
