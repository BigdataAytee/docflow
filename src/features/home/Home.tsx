/**
 * Home (§G) — "the only place all four types appear together".
 *
 * One plain sentence, two sums of money, a line for each thing that needs
 * somebody (owner, 1 Jan 2027), a search field and the type tiles. The connectivity pill is truthful: it is
 * driven by real connection plus pending work, never by a simulated toggle.
 *
 * Laid out from `docs/design-reference/prototype.html`, which is the
 * pixel-level authority for these surfaces. Three things in it are not what
 * a reading of §F alone would produce, and each is deliberate:
 *
 * · **The stat cards are INSIDE the header**, not overlapping its lower
 *   edge — translucent white on the blue, with a lit top border. That is why
 *   the header can end in a plain rounded edge and a blue shadow: there is
 *   nothing straddling it that needs the join disguised.
 * · **The type tiles are LIGHT**, not saturated blocks of the type colour.
 *   Each is a glass pane washed with its type's tint, carrying a tinted icon
 *   square, a count chip and dark text. Four solid colour blocks would be
 *   the loudest thing on the screen; §G wants the two figures above them to
 *   be.
 * · **The count is a chip in the corner**, which is also what makes the tile
 *   legible at 200% text: the number never competes with the label for the
 *   same line.
 *
 * The Voice and Scan controls §G places here render only when this screen is
 * given something for them to DO. They are absent by default, and that is a
 * deliberate deviation from the drawing: §N is explicit that an unavailable
 * capability is stated plainly rather than dressed up, and a round microphone
 * that opens nothing is the dressed-up version. The slot is here, in the
 * place and shape the prototype draws; Phase 6 supplies the handlers.
 */

import { type CSSProperties, type ReactNode, useState } from 'react'

import { useCompany } from '../../app/context'
import { pluralLabel } from '../../domain/locale/profile'
import { format } from '../../domain/locale/data/strings'
import { ConnectivityPill, Icon, TYPE_PALETTE } from '../../ui'
import { DOCUMENT_TYPES, type DocumentType } from '../../domain/documents/types'
import type { Amounts, Standing } from '../../app/standing'
import { todayIso } from '../../domain/dates/calendar'
import { formatMoney, formatMoneyCompact } from '../customers/formatMoney'
import { Attention } from './Attention'
import { keepHidden, readHidden } from './hidden'
import { type Place, amountsIn, summaryOf } from './summary'
import { SetupChecklist } from './SetupChecklist'
import type { ChecklistItem, ChecklistItemId } from '../onboarding/checklist'

export interface HomeProps {
  readonly businessName: string
  readonly userName: string
  readonly now: Date
  readonly online: boolean
  readonly pendingCount: number
  readonly failedCount: number
  /** What is shown is the copy kept here, and newer is on its way. */
  readonly updating?: boolean
  /** Nothing has been read yet: the page is drawn, and the figures come as they are known. */
  readonly loading?: boolean
  /** What is owed, and what is waiting. Null in it is not known, and is said so: it is never nothing. */
  readonly standing: Standing
  readonly onGo: (to: Place) => void
  readonly counts: Readonly<Record<DocumentType, number>> | null
  /** What could not be loaded, above the tiles. */
  readonly notice?: ReactNode
  readonly onOpenType: (type: DocumentType) => void
  /**
   * THE FIFTH TILE (the owner's decision of 22 Dec 2026).
   *
   * Enquiries are not a document type, so they are not in `counts` and not in
   * the four-tile grid's map: a request is never issued, never printed and
   * never sent. It earns a place on the front screen anyway, because on a
   * trading day it is what arrives FIRST — the four tiles are what a trader
   * sends, this is what they were sent.
   *
   * The count is the UNTREATED one, not the total: a badge that counts
   * answered enquiries counts work already done, which is noise on a screen
   * whose whole job is what to do next.
   */
  readonly untreatedRequests?: number | null
  readonly onOpenRequests?: () => void
  readonly onSearch: (query: string) => void
  /** The company's logo, once there is one. §G's holder is empty until then. */
  readonly logoUrl?: string
  /** Where "Tap to add your logo" goes. Absent leaves the holder inert. */
  readonly onAddLogo?: () => void
  readonly onLogOut?: () => void
  /**
   * §G's two round controls. Always rendered now, per the accepted
   * reference — and what they DO when a model is not installed is say so
   * (§N), never a success message for work that did not happen.
   */
  readonly onVoice?: () => void
  readonly onScan?: () => void
  /** §N's honest line, shown under the controls once one is pressed. */
  readonly captureNotice?: string
  /**
   * §L4's bounded catch-up, said out loud. Absent when nothing was dropped —
   * and never an empty string, so "no months skipped" cannot render as a
   * blank notice claiming something happened.
   */
  readonly repeatsSkipped?: readonly string[]
  /** §18's "Your next steps". Absent once finished or dismissed. */
  readonly setup?: {
    readonly items: readonly ChecklistItem[]
    readonly onStart: (id: ChecklistItemId) => void
    readonly onGuide: () => void
    readonly onHide: () => void
  }
  /**
   * §G: "typing replaces the body with results". When this is present the
   * tiles and the attention list step aside for it — the header, the stat
   * cards and the field itself stay, so the way back is always on screen.
   */
  readonly searchQuery?: string
  readonly results?: ReactNode
}

/**
 * The tile class per type, written out in full.
 *
 * Not `tile-${type}`. Tailwind scans the SOURCE for class names and drops any
 * component-layer class it cannot find there, so a name assembled at runtime
 * is a name that ships as nothing — the tiles rendered white, with every
 * colour variable undefined. Spelling them out is what makes them survive the
 * build, and it is also the only form a reader can grep.
 */
const TILE_CLASS: Readonly<Record<DocumentType, string>> = {
  invoice: 'tile-invoice',
  quotation: 'tile-quotation',
  receipt: 'tile-receipt',
  waybill: 'tile-waybill',
}

function greeting(now: Date, strings: ReturnType<typeof useCompany>['strings']): string {
  const hour = now.getHours()
  if (hour < 12) return strings.home.greetingMorning
  if (hour < 17) return strings.home.greetingAfternoon
  return strings.home.greetingEvening
}

const COVERED = '••••'

/**
 * One of the two sums, and the part of it worth knowing. Each is the way to the
 * list it adds up. Translucent rather than glass, because it is INSIDE the header.
 */
function StatCard({ title, amounts, emptyLabel, tone, isHidden, onOpen, part }: {
  title: string
  amounts: Amounts | null
  emptyLabel: string
  /** `in` is money that arrived, and reads green; `owed` keeps brand blue. */
  tone: 'in' | 'owed'
  /** Covered: nor whether there is nothing, which is a figure too. */
  isHidden: boolean
  onOpen: () => void
  part?: { readonly text: string; readonly exact: string; readonly onOpen: () => void; readonly isBad: boolean } | undefined
}) {
  const { strings } = useCompany()
  const entries = [...(amounts?.values() ?? [])].filter(({ minor }) => minor !== 0)
  return (
    // `min-w-0`: a flex item will not shrink below its content otherwise, and at 200% text the page went wider than the phone.
    <section className="stat-card min-w-0 flex-1 rounded-[15px] px-2.5 py-1 text-start" aria-label={title}>
      <button type="button" onClick={onOpen} className="tap-scale block min-h-tap w-full py-1.5 text-start">
        {isHidden && amounts !== null ? (
          <span className="block text-[23px] font-semibold leading-tight opacity-85">
            <span aria-hidden="true">{COVERED}</span>
            <span className="sr-only">{strings.home.moneyHidden}</span>
          </span>
        ) : entries.length === 0 ? (
          <span className="block text-[17px] font-semibold leading-tight opacity-85">{amounts === null ? strings.unavailable.figure : emptyLabel}</span>
        ) : (
          // One line per currency, never a combined figure (§G, §V).
          entries.map((amount) => (
            <span key={amount.currency} className="block text-[23px] font-semibold leading-tight tabular-nums" style={{ color: tone === 'in' ? 'var(--money-in)' : 'var(--money-owed)' }}>
              {/* Shortened on screen, EXACT to a reader, and exact on the list behind it. */}
              <span aria-hidden="true">{formatMoneyCompact(amount)}</span>
              <span className="sr-only">{formatMoney(amount)}</span>
            </span>
          ))
        )}
        <span className="mt-0.5 block text-[11px] font-medium text-stat-label">{title}</span>
      </button>
      {part !== undefined && (
        <button type="button" onClick={part.onOpen} className={`tap-scale block min-h-tap w-full border-t border-edge/10 text-start text-[12px] font-semibold tabular-nums ${part.isBad ? 'text-status-warn' : 'text-stat-label'}`}>
          <span aria-hidden="true">{part.text}</span>
          <span className="sr-only">{part.exact}</span>
        </button>
      )}
    </section>
  )
}

/** Where a figure will be, before it is known. */
const Coming = ({ className }: { className: string }) => <span aria-hidden="true" className={`block rounded-lg motion-safe:animate-pulse bg-on-accent/30 ${className}`} />

/**
 * §G's logo holder: "white rounded square with a thin inner margin; the logo
 * scales to touch the margin — square nearly fills, wide spans width, tall
 * runs height — never cropped."
 *
 * `object-contain` is the whole of "never cropped", and it is the reason this
 * is an `<img>` in a padded box rather than a background image: a background
 * would need `contain` restated at every size, and `cover` is one word away.
 */
function LogoHolder({
  logoUrl,
  label,
  onAdd,
}: {
  logoUrl?: string
  label: string
  onAdd?: () => void
}) {
  const inner =
    logoUrl === undefined ? (
      <Icon name="photo" size={1.05} className="opacity-70" />
    ) : (
      <img src={logoUrl} alt="" className="h-8 w-8 object-contain" />
    )

  const box =
    'grid h-[38px] w-[38px] shrink-0 place-items-center overflow-hidden rounded-xl bg-on-accent p-[3px] text-ink'
  const lift: CSSProperties = {
    boxShadow: '0 4px 12px rgba(9,15,45,.35), inset 0 1px 0 #fff',
  }

  // Inert when there is nowhere to go — and then not a button at all, rather
  // than a button that does nothing when pressed.
  if (onAdd === undefined) {
    return (
      <span aria-hidden="true" className={box} style={lift}>
        {inner}
      </span>
    )
  }

  return (
    <button type="button" onClick={onAdd} aria-label={label} className={`${box} tap-scale`} style={lift}>
      {inner}
    </button>
  )
}

export function Home({
  businessName,
  userName,
  now,
  online,
  pendingCount,
  failedCount,
  updating = false,
  loading = false,
  standing,
  onGo,
  counts,
  onOpenType,
  untreatedRequests,
  onOpenRequests,
  onSearch,
  logoUrl,
  onAddLogo,
  onLogOut,
  onVoice,
  onScan,
  captureNotice,
  repeatsSkipped,
  setup,
  searchQuery,
  results,
  notice,
}: HomeProps) {
  const { profile, strings, isDemo } = useCompany()
  const has = (amounts: Amounts | null): boolean => amounts !== null && amountsIn(amounts, strings) !== ''
  const exactly = (amounts: Amounts | null): string => [...(amounts?.values() ?? [])].map((amount) => formatMoney(amount)).join(strings.home.and)
  const [isHidden, setHidden] = useState(readHidden)
  const part = (sentence: string, amounts: Amounts | null) => ({
    text: format(sentence, { amount: isHidden ? COVERED : amountsIn(amounts, strings) }),
    exact: format(sentence, { amount: isHidden ? strings.home.moneyHidden : exactly(amounts) }),
  })
  const { owed, owedLate, received, receivedToday } = standing
  // With nothing owed and nothing in, two empty cards say less than the sentence above them.
  const showsMoney = owed === null || received === null || has(owed) || has(received)
  const unknown = loading ? strings.common.loading : strings.unavailable.figure

  return (
    <div className="pb-[118px]">
      {/*
        Home's header, SOFTENED — the one surface where the accepted
        reference overrules the earlier prototype outright. A later
        stylesheet repaints `#vHome > .hd` pale, turns its text navy, and
        hides both decorations with `#vHome > .hd > span { display: none }`.
        So the corner circle and the travelling sheen are not omitted here;
        they were taken out.
      */}
      <header className="header-soft relative overflow-hidden rounded-b-[30px] p-3.5 pt-[max(0.875rem,env(safe-area-inset-top))]">
        <div className="relative flex items-center gap-2.5">
          <LogoHolder
            {...(logoUrl === undefined ? {} : { logoUrl })}
            label={strings.home.addLogo}
            {...(onAddLogo === undefined ? {} : { onAdd: onAddLogo })}
          />

          <div className="min-w-0 flex-1">
            <p className="truncate text-[11px] font-semibold">{businessName}</p>
            {/*
              §G's "Tap to add your logo until one is set". It is a hint for
              the control beside it, which already carries that same sentence
              as its name — so this copy is hidden from a reader rather than
              announced twice.
            */}
            {logoUrl === undefined && (
              <p aria-hidden="true" className="truncate text-[9.5px] text-header-muted">
                {strings.home.addLogo}
              </p>
            )}
          </div>

          <ConnectivityPill
            hasAccount={!isDemo}
            online={online}
            pendingCount={pendingCount}
            failedCount={failedCount}
            updating={updating}
            labels={{
              saved_local: strings.sync.savedLocal,
              waiting: strings.sync.waiting,
              uploaded: strings.sync.uploaded,
              no_connection: strings.sync.noConnection,
              needs_review: strings.sync.needsReview,
              updating: strings.sync.updating,
            }}
          />

          {onLogOut !== undefined && (
            <button
              type="button"
              onClick={onLogOut}
              aria-label={strings.home.logOut}
              className="tap-scale grid h-[26px] w-[26px] shrink-0 place-items-center rounded-[9px] bg-on-accent/45 text-header-muted"
            >
              <Icon name="logout" size={0.9} />
            </button>
          )}
        </div>

        {/*
          The page's h1. It was a paragraph, so Home — the app's first screen —
          opened with a level-2 heading and nothing above it, and a reader
          jumping by heading could not tell where the page began. The biggest
          line on the screen is now also the biggest line in the outline.
        */}
        <div className="relative mt-3 flex items-center justify-between gap-2">
          <h1 className="min-w-0 text-[13px] font-medium text-header-muted">
            {greeting(now, strings)}
            {userName === '' ? '' : `, ${userName}`}
          </h1>
          {/* Always here, sums or none: one that came and went could not be found (owner, 2 Jan 2027). */}
          <button
            type="button"
            onClick={() => {
              keepHidden(!isHidden)
              setHidden(!isHidden)
            }}
            className="tap-scale flex min-h-tap shrink-0 items-center gap-1.5 rounded-full stat-card px-3.5 text-[13px] font-semibold"
          >
            <Icon name={isHidden ? 'eye-off' : 'eye'} size={1.1} />
            {isHidden ? strings.home.showMoney : strings.home.hideMoney}
          </button>
        </div>
        {loading ? (
          <div role="status" aria-label={strings.common.loading} className="relative space-y-3 pb-1 pt-1.5">
            <Coming className="h-5 w-4/5" />
            <div className="flex gap-2.5">
              <Coming className="h-[62px] flex-1" />
              <Coming className="h-[62px] flex-1" />
            </div>
          </div>
        ) : (
          <>
            {/* Most days the only thing that is read, so it is the biggest thing said. */}
            <div data-summary className="relative mb-2 text-[17px] font-semibold leading-snug">
              {summaryOf(standing, strings, profile, isHidden).map(({ text, to }) =>
                to === undefined ? (
                  <p key={text} className="py-1">{text}</p>
                ) : (
                  <button key={text} type="button" onClick={() => onGo(to)} className="tap-scale block min-h-tap w-full py-1 text-start">
                    {text}
                  </button>
                ),
              )}
            </div>
            {isHidden && !(showsMoney && !standing.isNew) && <p role="status" className="relative text-[13px]">{strings.home.nothingToHide}</p>}
            {showsMoney && !standing.isNew && (
              <div className="relative flex items-start gap-2.5">
                <StatCard
                  title={strings.home.outstanding}
                  amounts={owed}
                  emptyLabel={strings.home.nothingOutstanding}
                  tone="owed"
                  isHidden={isHidden}
                  onOpen={() => onGo('owing')}
                  part={has(owedLate) ? { ...part(strings.home.ofWhichLate, owedLate), onOpen: () => onGo('overdue'), isBad: true } : undefined}
                />
                <StatCard
                  title={strings.home.receivedThisMonth}
                  amounts={received}
                  emptyLabel={strings.home.nothingReceived}
                  tone="in"
                  isHidden={isHidden}
                  onOpen={() => onGo('received')}
                  part={has(receivedToday) ? { ...part(strings.home.ofWhichToday, receivedToday), onOpen: () => onGo('receivedToday'), isBad: false } : undefined}
                />
              </div>
            )}
          </>
        )}
      </header>

      <div className="px-3.5 pt-[13px]">
        <label className="glass-pill flex min-h-tap items-center gap-2 rounded-full px-3.5">
          {/*
            No `sr-only` label here: the input carries `aria-label` with the
            same words, and a wrapping `<label>` whose text content repeats it
            names the field TWICE — a reader announces "the label, the label, search
            box". The reading-order sweep is what found it: the span is
            clipped off-screen, so it is heard before the input and seen after
            it, and an inversion is what a duplicate label looks like from the
            outside.
          */}
          <Icon name="search" size={0.95} className="shrink-0 opacity-70" />
          <input
            type="search"
            value={searchQuery ?? ''}
            onChange={(event) => onSearch(event.target.value)}
            placeholder={strings.home.searchEverything}
            aria-label={strings.home.searchEverything}
            className="w-full min-w-0 border-0 bg-transparent py-2.5 text-sm outline-none placeholder:text-ink/45"
          />
        </label>
      </div>

      {/* §G: typing replaces the body. The header, the stat cards and the
          field above stay put, so there is always a way back. */}
      {notice}
      {results ?? (
        <div className="px-3.5">
          {!loading && <Attention standing={standing} today={todayIso(now)} onOpen={onGo} />}
          {/* §18's checklist, above the capture controls as the reference has it. */}
          {setup !== undefined && (
            <SetupChecklist
              items={setup.items}
              onStart={setup.onStart}
              onGuide={setup.onGuide}
              onHide={setup.onHide}
            />
          )}

          {/*
            §G's two round controls, at either end of the row.
            
            They are always here now. What changes with the §N capability
            ladder is what they SAY: with no model installed they explain
            that plainly rather than pretending to record anything.
          */}
          {/*
            THE TILE IS THEMED, and it has to be because the ink on it is.

            These were a hardcoded `linear-gradient(#fff,#e9eeff)` — a light
            pill in both themes — carrying `text-brand-ink`, which is a pale
            blue in dark. Pale blue on white is 2.0:1, under §F's floor for a
            glyph, and it was found by looking at the phone rather than by the
            contrast sweep, which walks TEXT nodes and these are icons.

            `--pill-image` is the same shape in both themes: a lit pill,
            light over a light page and a lifted navy over a dark one.
          */}
          <div className="my-3 flex justify-between px-0.5">
            {onVoice !== undefined && (
              <button
                type="button"
                onClick={onVoice}
                aria-label={strings.common.voice}
                className="raised-soft tap-scale grid h-11 w-11 place-items-center rounded-full text-brand-ink"
                style={{
                  backgroundImage: 'var(--pill-image)',
                  border: '1px solid var(--pill-border)',
                }}
              >
                <Icon name="microphone" size={1.25} />
              </button>
            )}
            <button
              type="button"
              onClick={onScan}
              aria-label={strings.common.scan}
              className="raised-soft tap-scale grid h-11 w-11 place-items-center rounded-full text-brand-ink"
              style={{
                backgroundImage: 'var(--pill-image)',
                border: '1px solid var(--pill-border)',
              }}
            >
              <Icon name="camera" size={1.25} />
            </button>
          </div>

          {/*
            The months a long offline gap dropped. §L4 bounds the catch-up
            rather than dumping five years of drafts into the list, and
            requires the ones it skipped to be NAMED — an owner should be
            told, not left to count backwards and find eleven missing.
          */}
          {repeatsSkipped !== undefined && repeatsSkipped.length > 0 && (
            <p
              role="status"
              className="mb-3 rounded-xl bg-status-warn-tint px-3 py-2 text-[10.5px] leading-relaxed text-status-warn"
            >
              {format(strings.home.repeatsSkipped, {
                count: repeatsSkipped.length,
                months: repeatsSkipped.join(', '),
              })}
            </p>
          )}

          {captureNotice !== undefined && (
            <p
              role="status"
              className="mb-3 rounded-xl bg-status-warn-tint px-3 py-2 text-[10.5px] leading-relaxed text-status-warn"
            >
              {captureNotice}
            </p>
          )}

          <ul className="grid grid-cols-2 gap-3 pt-3">
            {/* First, straight under the two round controls (owner, 31 Dec 2026): it is what arrives first. */}
            {onOpenRequests !== undefined && (
              <li className="col-span-2 min-w-0">
                <button
                  type="button"
                  onClick={onOpenRequests}
                  data-requests-card
                  /*
                    FULL WIDTH, and deliberately not a fifth coloured plate in
                    the 2-up grid: five tiles in two columns leave one hanging,
                    and the hanging one would read as a fourth-and-a-half
                    document type. A strip says "different kind of thing"
                    without a word of explanation.
                  */
                  className="glass tap-scale relative flex min-h-tap w-full min-w-0 items-center gap-3 rounded-[18px] p-3 text-start"
                  aria-label={
                    untreatedRequests === null
                      ? `${strings.requests.title}: ${unknown}`
                      : (untreatedRequests ?? 0) === 0
                      ? strings.requests.title
                      : untreatedRequests === 1
                        ? strings.requests.oneCount
                        : format(strings.requests.countLine, {
                            count: String(untreatedRequests ?? 0),
                          })
                  }
                >
                  <span
                    aria-hidden="true"
                    className="raised-soft grid h-[34px] w-[34px] shrink-0 place-items-center rounded-[11px] bg-surface"
                  >
                    <Icon name="list" size={1.15} />
                  </span>
                  <span className="min-w-0 flex-1 text-[14px] font-semibold [overflow-wrap:anywhere]">
                    {strings.requests.tile}
                  </span>
                  {/*
                    The badge appears only when something is waiting. A zero
                    in a circle is a notification that nothing happened.
                  */}
                  {untreatedRequests === null && <span className="text-xs opacity-70">{loading ? '–' : unknown}</span>}
                  {(untreatedRequests ?? 0) > 0 && (
                    <span
                      aria-hidden="true"
                      data-requests-count
                      className="rounded-full bg-status-warn-tint px-2.5 py-0.5 text-[12px] font-semibold tabular-nums text-status-warn"
                    >
                      {untreatedRequests}
                    </span>
                  )}
                </button>
              </li>
            )}

            {DOCUMENT_TYPES.map((type) => {
              const palette = TYPE_PALETTE[type]
              return (
                // `min-w-0` for the same reason as the stat cards above: a
                // GRID item also defaults to `min-width: auto`, so the widest
                // label held the column open and `break-words` never got the
                // chance to wrap it.
                <li key={type} className="min-w-0">
                  <button
                    type="button"
                    onClick={() => onOpenType(type)}
                    data-type-card={type}
                    // Read aloud, the plate and the chip run together as
                    // "Invoice 3", which sounds like a reference number. The
                    // count line says it properly in every language.
                    //
                    // The STANDALONE plural here, not the sentence form: this
                    // is the accessible NAME of a control, and a name should
                    // be the word the tile visibly says. The sentence form
                    // belongs where the count line is prose — the list hero.
                    aria-label={
                      counts === null
                        ? `${pluralLabel(profile, type)}: ${unknown}`
                        : format(strings.lists.countLine, { count: counts[type], label: pluralLabel(profile, type) })
                    }
                    // The five colours a tile carries are keyed by the
                    // INTERNAL type in `src/index.css`, so they flip with the
                    // theme. Inline they could not — and a hex reached
                    // through a variable is invisible to the dark-mode sweep,
                    // so this is the one place where the class IS the check.
                    /*
                      BIGGER, because these four are the front door.
                      
                      `min-h` rather than a fixed height: the floor is what a
                      thumb needs, and the card grows past it when a label
                      wraps to three lines at 200% text. A fixed height would
                      clip "Bons de livraison" — the longest label any locale
                      has — which is the failure this is sized around rather
                      than around English.
                    */
                    className={`tile ${TILE_CLASS[type]} sheen tap-scale relative flex min-h-[104px] w-full min-w-0 flex-col items-start rounded-[20px] p-3.5 text-start`}
                  >
                    {/* The count, out of the label's way (see the file note). */}
                    <span
                      aria-hidden="true"
                      data-type-count
                      className="tile-chip tile-ink absolute end-3 top-3 rounded-full px-2.5 py-0.5 text-[12px] font-semibold tabular-nums"
                    >
                      {counts === null ? '–' : counts[type]}
                    </span>

                    <span
                      aria-hidden="true"
                      data-type-plate
                      className="tile-plate grid h-[46px] w-[46px] place-items-center rounded-[15px]"
                      /*
                        INK, NOT THE ACCENT.
                        
                        The plate is the type's own tint, which is a pale
                        wash in light and a DARK one in dark — and the glyph
                        on it was §F's locked accent either way. On a dark
                        plate that is 1.09:1: the four cards on the front
                        screen of the app had nothing visible in them, and
                        the owner reported it before any guard did, because
                        the contrast sweep walked text and an icon has none.
                      */
                      style={{ color: palette.ink }}
                    >
                      <Icon name={palette.icon} size={1.4} />
                    </span>

                    {/*
                      `overflow-wrap: anywhere`, not `break-words`. The two
                      differ in exactly the case that bit here: `break-word`
                      breaks a long word to avoid overflowing, but does not
                      reduce the element's min-content width — so "Quotation"
                      at 200% text still held the tile 157px wide in a 151px
                      column. `anywhere` does shrink it.
                    */}
                    <span
                      data-type-label
                      className="tile-ink mt-2.5 text-[14px] font-semibold leading-tight [overflow-wrap:anywhere]"
                    >
                      {pluralLabel(profile, type)}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}
