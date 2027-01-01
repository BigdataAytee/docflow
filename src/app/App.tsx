/**
 * The app root: repositories, company context, routes (§C).
 *
 * The locale profile is derived from the COMPANY's saved region, so a region
 * change in Settings re-renders the whole tree under a new profile and §D's
 * "effective immediately, offline, everywhere at once" needs no broadcast.
 * Issued documents keep their frozen labels because those live on the record
 * (§D.2, §M), not in this profile.
 *
 * Nothing here reaches a database. The repositories are handed in, so the same
 * routes run on memory (dev and tests), SQLite (Phase 4) and Supabase (Phase
 * 5) without a line changing above this file (CLAUDE.md).
 */

import { regionProfile } from '../features/settings/region'
import { useEffect, useMemo, type ReactNode } from 'react'
import {
  Navigate,
  Route,
  Routes,
  MemoryRouter,
  BrowserRouter,
  useLocation,
} from 'react-router-dom'

import { CompanyProvider, useCompany } from './context'
import { AppDataProvider, type Part, useAppData } from './store'
import { PaletteProvider } from './PaletteHost'
import { AccountNotice } from './AccountNotice'
import { NearNotice } from './NearNotice'
import { Relies, ScreenGuard, TryAgain } from './Unavailable'
import { ReviewProvider } from './ReviewHost'
import { UndoBar } from './UndoBar'
import { LeavingChat } from './LeavingChat'
import { MoveOn } from './MoveOn'
import { Shell } from './Shell'
import { useJobs } from './useJobs'
import {
  ANALYTICS, ASSISTANT, DELIVERIES, JOBS, RECEIVED,
  CUSTOMERS,
  HOME,
  ONBOARDING,
  REQUESTS,
  SETTINGS,
  SETTINGS_PANELS,
} from './paths'
import { DEV_COMPANY_ID } from './seed'
import { ThemeProvider } from '../features/theme/ThemeContext'
import type { Repositories } from '../data/repositories'
import { EmptyState, SkeletonList } from '../ui'
import { localeProfileOf } from '../features/settings/region'
import type { LocaleProfile } from '../domain/locale/profile'
import { hasStringsFor } from '../domain/locale/data/strings'
import { HomeScreen } from './screens/HomeScreen'
import { ListScreen } from './screens/ListScreen'
import { SharedWatcher } from './SharedWatcher'
import { IntakeProvider } from './intake/Intake'
import { OnboardingScreen } from './screens/OnboardingScreen'
import { shouldOnboard } from '../features/onboarding/flow'
import { onboardingDismissed } from '../features/onboarding/dismissed'
import { PublicLinkPage } from '../public/PublicLinkPage'
import { AccountGate } from './AccountGate'
import { BackendBoundary } from './BackendBoundary'
import { DemoBanner } from './DemoBanner'
import type { Backend } from '../data/backend'
import { LockGate } from '../features/settings/lock/LockGate'
import { connectReader } from '../features/capture/online'
import { connectAssistant } from './assistant/connect'
import { fetchTheRest, later } from './later'

// Home, the lists and the first questions come with the app; these follow it,
// the smallest a tap from Home first.
const customers = later(() => import('./screens/CustomersScreen'), true)
const CustomersScreen = customers('CustomersScreen')
const ContactScreen = customers('ContactScreen')
const StatementScreen = customers('StatementScreen')
const requests = later(() => import('./screens/RequestsScreen'), true)
const RequestsScreen = requests('RequestsScreen')
const RequestScreen = requests('RequestScreen')
const DocumentScreen = later(() => import('./screens/DocumentScreen'), true)('DocumentScreen')
const builder = later(() => import('./screens/BuilderScreen'), true)
const BuilderScreen = builder('BuilderScreen')
const NewDocumentScreen = builder('NewDocumentScreen')
const AnalyticsScreen = later(() => import('./screens/AnalyticsScreen'))('AnalyticsScreen')
const settings = later(() => import('./screens/SettingsScreen'))
const SettingsIndexScreen = settings('SettingsIndexScreen')
const SettingsPanelScreen = settings('SettingsPanelScreen')
const DeliveriesScreen = later(() => import('./screens/DeliveriesScreen'))('DeliveriesScreen')
const ReceivedScreen = later(() => import('./screens/ReceivedScreen'))('ReceivedScreen')
const JobsScreen = later(() => import('./screens/JobsScreen'))('JobsScreen')
const AssistantScreen = later(() => import('./screens/AssistantScreen'), true)('AssistantScreen')
const WelcomeScreen = later(() => import('./screens/WelcomeScreen'))('WelcomeScreen')

export interface AppProps {
  /**
   * Injected repositories win over everything. Tests and stories pass them,
   * and doing so keeps this component free of any decision about backends —
   * `backend` below is only consulted when nobody has said.
   */
  readonly repositories?: Repositories
  readonly companyId?: string
  /**
   * How to get the backend, NOT the backend itself.
   *
   * A function rather than a value so that resolving it can be deferred to the
   * routes that need one — the public link pages do not, and making a customer
   * download a database client before their page renders is exactly the cost
   * this shape removes (Rule #1).
   */
  readonly loadBackend?: () => Promise<Backend>
  /** Tests and stories drive the URL in memory; the app uses the address bar. */
  readonly router?: 'browser' | 'memory'
  readonly initialPath?: string
}

/**
 * The app, once the backend is known.
 *
 * An account has no company until somebody signs in, so it sits behind the
 * gate; a demo already knows its company and mounts straight away — and says
 * that it is a demo, on every screen, because §R does not allow one to be
 * passed off as an account.
 */
function mounted(backend: Backend) {
  // An enquiry's pictures are read by whoever this says, before any arrive.
  connectReader(backend.kind === 'account' ? (backend.pictureReader ?? null) : null)
  connectAssistant(backend.kind === 'account' ? (backend.assistant ?? null) : null)
  if (backend.kind === 'account') {
    return (
      <AccountGate session={backend.session}>
        {(signedInCompanyId) => (
          <ProfileGate companyId={signedInCompanyId} repositories={backend.repositories}>
            <AppRoutes />
          </ProfileGate>
        )}
      </AccountGate>
    )
  }
  return (
    <>
      <DemoBanner durable={backend.durable} />
      <ProfileGate companyId={backend.companyId} repositories={backend.repositories} isDemo>
        <AppRoutes />
      </ProfileGate>
    </>
  )
}

export function App(props: AppProps = {}) {
  // The theme wraps everything, because `.dark` is a property of the document
  // and not of whichever screen happens to be open.
  return (
    <ThemeProvider>
      <AppTree {...props} />
    </ThemeProvider>
  )
}

function AppTree({
  repositories,
  companyId = DEV_COMPANY_ID,
  loadBackend,
  router = 'browser',
  initialPath = HOME,
}: AppProps = {}) {
  /*
    A caller who hands over repositories has already decided where the records
    come from, so that path resolves no backend at all — which is what keeps
    every existing test working unchanged and free of `import.meta.env`.
  */
  const privateTree =
    repositories !== undefined ? (
      <ProfileGate companyId={companyId} repositories={repositories}>
        <AppRoutes />
      </ProfileGate>
    ) : loadBackend !== undefined ? (
      <BackendBoundary load={loadBackend}>{mounted}</BackendBoundary>
    ) : (
      // Neither is a programming error rather than a state a user can reach:
      // the composition root always passes one. Said out loud rather than
      // rendering an empty app that looks like it lost the records.
      <p role="alert">App needs either `repositories` or `loadBackend`.</p>
    )

  const tree = (
    <Routes>
      {/*
        The public pages sit ABOVE the providers, deliberately. Inside them
        they would load the OWNER's company, records and locale — for a
        stranger holding a link. A customer has no account and no company
        (§P); what they see comes from the edge function and nowhere else.

        They sit above the ACCOUNT GATE for the same reason, and it matters
        more: a customer following a link has no account at all, and must
        never be shown a sign-in screen to read a document sent to them.
      */}
      <Route path="/accept/:token" element={<PublicLinkPage kind="accept" />} />
      <Route path="/sign/:token" element={<PublicLinkPage kind="sign" />} />
      <Route path="*" element={privateTree} />
    </Routes>
  )

  // A tap changes the screen at once: with transitions the old one stays up,
  // still pressable, until the next has been fetched and drawn.
  return router === 'memory' ? (
    <MemoryRouter useTransitions={false} initialEntries={[initialPath]}>{tree}</MemoryRouter>
  ) : (
    <BrowserRouter useTransitions={false}>{tree}</BrowserRouter>
  )
}

/**
 * Loads the company far enough to know its region, then mounts the context the
 * screens read. Two providers, deliberately: the locale profile has to exist
 * before any screen resolves a word (Rule #4), and the records come after.
 */
function ProfileGate({
  companyId,
  repositories,
  isDemo = false,
  children,
}: {
  companyId: string
  repositories: Repositories
  isDemo?: boolean
  children: ReactNode
}) {
  return (
    <CompanyProvider
      companyId={companyId}
      repositories={repositories}
      profile={{ locale: 'EN-NG' }}
      isDemo={isDemo}
    >
      <AppDataProvider>
        <LocaleFromCompany companyId={companyId} repositories={repositories} isDemo={isDemo}>
          {children}
        </LocaleFromCompany>
      </AppDataProvider>
    </CompanyProvider>
  )
}

function LocaleFromCompany({
  companyId,
  repositories,
  isDemo = false,
  children,
}: {
  companyId: string
  repositories: Repositories
  isDemo?: boolean
  children: ReactNode
}) {
  const { company, loading, error } = useAppData()

  const profile = useMemo<LocaleProfile>(() => {
    if (company === null) return { locale: 'EN-NG' }
    try {
      return localeProfileOf({
        region: company.localeRegion,
        language: company.localeLanguage,
      })
    } catch {
      // An unrecognised saved region must not brick the app; Settings is the
      // screen that fixes it, and it has to render to be reachable (§D).
      return { locale: 'EN-NG' }
    }
  }, [company])

  // §S: a language with no catalogue throws rather than serving English under
  // another flag, so the profile's own language is used only when it exists.
  const language = company !== null && hasStringsFor(company.localeLanguage)
    ? company.localeLanguage
    : 'en'

  const dateFormat = useMemo(() => {
    try {
      return regionProfile(company?.localeRegion ?? '').dateFormat
    } catch {
      return undefined
    }
  }, [company])

  if (loading) return <LoadingPage />

  return (
    <CompanyProvider
      companyId={companyId}
      repositories={repositories}
      profile={profile}
      language={language}
      {...(dateFormat === undefined ? {} : { dateFormat })}
      isDemo={isDemo}
    >
      {error === null ? (
        <PaletteProvider>
          <ReviewProvider>
            <LockGate>
              <AccountNotice />
              <NearNotice />
              {children}
            </LockGate>
          </ReviewProvider>
        </PaletteProvider>
      ) : (
        <LoadError />
      )}
    </CompanyProvider>
  )
}

function LoadingPage() {
  const { strings } = useCompany()
  return (
    <div className="px-4 py-6">
      <SkeletonList rows={4} label={strings.common.loading} />
    </div>
  )
}

/** Not one thing could be read: that is the connection, or the server. */
function LoadError() {
  const { strings } = useCompany()
  return (
    <div role="alert" className="px-4 py-10">
      <EmptyState title={strings.nav.somethingWrong} body={strings.unavailable.everything} action={<TryAgain />} />
    </div>
  )
}

/**
 * Sends a first run to the welcome (§R).
 *
 * `/welcome` has existed as a route since Phase 2 with nothing navigating to
 * it — a screen that cannot be reached is a screen that does not exist, which
 * is the same failure as a toggle wired to nothing. This is the piece that
 * was missing, and it wraps the SHELL routes only: the builder and the
 * welcome itself must stay reachable, or "start my first invoice" would bounce
 * straight back here.
 *
 * Waits for the load. A company reads as null until the repositories answer,
 * and a null company looks exactly like an unnamed one — redirecting on that
 * would send somebody with a perfectly good business to the welcome for the
 * length of a read, every launch.
 */
function FirstRunGate({ children }: { children: ReactNode }) {
  const { company, documents, loading, missing, asOf } = useAppData()
  // Unread is not unnamed: it would ask a trading business to set itself up.
  if (loading || asOf !== null || missing.includes('company') || missing.includes('documents')) return children
  const onboard = shouldOnboard({
    companyName: company?.name,
    dismissed: onboardingDismissed(),
    documentCount: documents.length,
  })
  return onboard ? <Navigate to={ONBOARDING} replace /> : children
}

/** Adding up what is owed takes all three. */
const MONEY: readonly Part[] = ['documents', 'payments', 'creditNotes']
/** A new document takes its number from the others, and its name from the book. */
const WRITING: readonly Part[] = ['company', 'documents', 'customers']

export function AppRoutes() {
  const waiting = useJobs().jobs?.length ?? 0
  useEffect(() => {
    void fetchTheRest()
    // What was said to the assistant is not for whoever signs in next.
    return () => void import('./assistant/chat').then(({ forgetChat }) => forgetChat())
  }, [])
  return (
    <IntakeProvider>
      {/*
        A screenshot shared into DocFlow lands wherever somebody happens to be
        standing, so the listener sits beside the routes rather than on one of
        them. It renders nothing and moves anybody only when one arrived.
      */}
      <SharedWatcher />
      <LeavingChat />
      <UndoBar />
      <Routes>
      {/* The builder and the welcome page are full-screen: no tab bar under a
          five-step flow, which §G gives its own ✕ and footer. */}
      <Route path="/welcome" element={<ScreenGuard><WelcomeScreen /></ScreenGuard>} />
      <Route path={ONBOARDING} element={<ScreenGuard><Relies on={['company', 'documents']}><OnboardingScreen /></Relies></ScreenGuard>} />
      <Route path="/new/:type" element={<ScreenGuard><Relies on={WRITING}><NewDocumentScreen /></Relies></ScreenGuard>} />
      <Route path="/edit/:id" element={<ScreenGuard><Relies on={WRITING} also={['assets', 'items']}><BuilderScreen /></Relies></ScreenGuard>} />

      {/*
        TWO SHELLS, and which one a screen gets is the whole of the rule.

        `ROOT_DESTINATIONS` in `paths.ts` names the five patterns that carry
        primary navigation; this group is built from that list and nothing
        else goes in it. Everything below is a detail or a workflow and gets
        the same chrome WITHOUT the nav — not hidden, not transparent, not
        pushed off-screen: absent, taking no layout space.

        The split lives here rather than in the screens because a screen
        asking "am I a detail page?" is the same question answered in as many
        places as there are screens, and the answers drift. A new route gets
        the right behaviour by being added to the right group, and the default
        — anything not written into `ROOT_DESTINATIONS` — is no nav.
      */}
      <Route
        element={
          <FirstRunGate>
            <Shell nav waiting={waiting} />
          </FirstRunGate>
        }
      >
        <Route path={HOME} element={<><MoveOn /><HomeScreen /></>} />
        <Route path="/list/:type" element={<ListScreen />} />
        <Route path={REQUESTS} element={<Relies on={['requests']} also={['documents', 'customers']}><RequestsScreen /></Relies>} />
        <Route path={CUSTOMERS} element={<Relies on={['customers']} also={MONEY}><CustomersScreen /></Relies>} />
        <Route path={ANALYTICS} element={<Relies on={[...MONEY, 'expenses', 'company']} also={['customers', 'assets']}><AnalyticsScreen /></Relies>} />
        <Route path={SETTINGS} element={<SettingsIndexScreen />} />
      </Route>

      <Route
        element={
          <FirstRunGate>
            <Shell nav={false} />
          </FirstRunGate>
        }
      >
        <Route path="/doc/:id" element={<Relies on={['documents', 'company']}><DocumentScreen /></Relies>} />
        <Route path={ASSISTANT} element={<><MoveOn /><AssistantScreen /></>} />
        <Route path={DELIVERIES} element={<Relies on={['documents']} also={['customers']}><DeliveriesScreen /></Relies>} />
        <Route path={RECEIVED} element={<Relies on={['payments']} also={['customers', 'documents']}><ReceivedScreen /></Relies>} />
        <Route path={JOBS} element={<Relies on={['requests', 'documents']} also={['customers', 'company']}><JobsScreen /></Relies>} />
        <Route path="/requests/:id" element={<Relies on={['requests']} also={['documents', 'customers', 'company']}><RequestScreen /></Relies>} />
        <Route path="/customers/:customerId" element={<Relies on={['customers']} also={MONEY}><ContactScreen /></Relies>} />
        <Route path="/customers/:customerId/statement/:currency" element={<Relies on={[...MONEY, 'customers', 'company']}><StatementScreen /></Relies>} />
        <Route path="/settings/:panel" element={<SettingsPanelScreen />} />
        <Route path="*" element={<NotFound />} />
      </Route>
      </Routes>
    </IntakeProvider>
  )
}

function NotFound() {
  const location = useLocation()
  // A mistyped settings panel belongs on the settings index, not on a dead end.
  if (location.pathname.startsWith('/settings/')) {
    return <Navigate to={`/settings/${SETTINGS_PANELS[0]}`} replace />
  }
  return <NotFoundBody />
}

function NotFoundBody() {
  const { strings } = useCompany()
  return (
    <div className="px-4 py-10">
      <EmptyState title={strings.nav.notFound} body={strings.nav.notFoundBody} />
    </div>
  )
}
