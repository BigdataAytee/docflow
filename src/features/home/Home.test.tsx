/**
 * Home and the per-type lists (§G).
 */

import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { CompanyProvider } from '../../app/context'
import { createMemoryRepositories, emptyState } from '../../data/repositories'
import { money } from '../../domain/money/money'
import type { LocaleProfile } from '../../domain/locale/profile'
import { DocumentList, type ListRow } from '../documents/DocumentList'
import type { Standing } from '../../app/standing'
import { Home } from './Home'

const NGN = (m: number) => money('NGN', m)
const some = (count: number, since?: string) => ({ ids: new Set(Array.from({ length: count }, (_, at) => `id${at}`)), ...(since === undefined ? {} : { since }) })
const none = some(0)
const naira = (major: number) => new Map(major === 0 ? [] : [['NGN', NGN(major * 100)]])
const QUIET: Standing = { dueToday: none, dueTomorrow: none, late: none, unquoted: none, toBill: none, unanswered: none, toDeliver: none, overdue: none, owing: none, owed: new Map(), owedLate: new Map(), received: new Map(), receivedToday: new Map(), isNew: false }

const wrap = (node: React.ReactNode, profile: LocaleProfile = { locale: 'EN-NG' }, isDemo = false) => {
  const repositories = createMemoryRepositories(emptyState())
  return render(
    <CompanyProvider companyId="co_1" repositories={repositories} profile={profile} language="en" isDemo={isDemo}>
      {node}
    </CompanyProvider>,
  )
}

const home = (over: Partial<React.ComponentProps<typeof Home>> = {}, profile?: LocaleProfile, isDemo?: boolean) => {
  const props: React.ComponentProps<typeof Home> = {
    businessName: 'Dynamic Renaissance Business Enterprises Ltd',
    userName: 'Sola',
    now: new Date('2026-09-11T09:00:00'),
    online: true,
    pendingCount: 0,
    failedCount: 0,
    standing: { ...QUIET, owed: naira(95_000), received: naira(50_000) },
    onGo: vi.fn(),
    counts: { invoice: 4, quotation: 2, receipt: 1, waybill: 3 },
    onOpenType: vi.fn(),
    onSearch: vi.fn(),
    ...over,
  }
  wrap(<Home {...props} />, profile, isDemo)
  return props
}

const summary = () => [...(document.querySelector('[data-summary]')?.children ?? [])].map((each) => each.textContent)
const lines = () => [...document.querySelectorAll('[data-attention]')].map((each) => each.textContent)

describe('The line at the top says what is so, the most urgent first, in two sentences at most', () => {
  it.each<[string, Partial<Standing>, string[]]>([
    ['quotes due, and money owed', { dueToday: some(2), unquoted: some(5), owed: naira(1_200_000), toDeliver: some(3) }, ['Two quotes due today.', '₦1.2M waiting to be collected.']],
    ['two kinds that are urgent', { dueToday: some(1), late: some(1), unquoted: some(2), owedLate: naira(5_000), owed: naira(5_000) }, ['One quote due today.', 'One quote is past its deadline.']],
    ['money late is not said again as money owed', { overdue: some(1), owedLate: naira(400_000), owed: naira(900_000), toDeliver: some(1) }, ['₦400K is overdue.', 'One delivery still to go out.']],
    ['a quote that is due is not also one to quote', { dueTomorrow: some(1), unquoted: some(1) }, ['One quote due tomorrow.']],
    ['nothing urgent', { toDeliver: some(3), unanswered: some(2) }, ['Nothing urgent.', 'Three deliveries still to go out.']],
    ['more than ten is in figures', { unquoted: some(14) }, ['Nothing urgent.', '14 requests to quote.']],
    ['two currencies, apart', { owed: new Map([['NGN', NGN(95_000_00)], ['USD', money('USD', 500_00)]]) }, ['Nothing urgent.', '₦95K and $500.00 waiting to be collected.']],
    ['nothing at all', {}, ['All clear — nothing waiting on you.']],
    ['a new account', { isNew: true }, ['Ready when you are. Make your first invoice.']],
    ['what nobody could read: not all clear', { owed: null, owing: null, overdue: null, owedLate: null }, []],
    ['nor nothing urgent', { unquoted: null, dueToday: null, dueTomorrow: null, late: null, toBill: null, toDeliver: some(1) }, ['One delivery still to go out.']],
  ])('%s', (_what, standing, said) => {
    home({ standing: { ...QUIET, ...standing } })
    expect(summary()).toEqual(said)
  })
  it('goes to what it says', async () => {
    const { onGo } = home({ standing: { ...QUIET, dueToday: some(2), owed: naira(5_000) } })
    await userEvent.click(screen.getByRole('button', { name: 'Two quotes due today.' }))
    expect(onGo).toHaveBeenLastCalledWith('today')
    await userEvent.click(screen.getByRole('button', { name: /waiting to be collected/ }))
    expect(onGo).toHaveBeenLastCalledWith('owing')
  })
})

describe('What needs attention: a line for each, and how long the oldest has waited', () => {
  it('in order, what is due first, each to its own list', async () => {
    const { onGo } = home({
      standing: { ...QUIET, dueToday: some(1), dueTomorrow: some(1), unquoted: some(3, '2026-09-07'), unanswered: some(2, '2026-09-10'), toDeliver: some(1, '2026-09-11'), overdue: some(1, '2026-08-30'), toBill: some(1, '2026-09-08') },
    })
    expect(lines()).toEqual(['Quotes due 21 today', 'Not yet quoted 3oldest 4 days', 'Invoices to make 1oldest 3 days', 'Waiting on a reply 2oldest 1 day', 'To deliver 1since today', 'Overdue 1oldest 12 days late'])
    for (const row of document.querySelectorAll<HTMLElement>('[data-attention]')) {
      await userEvent.click(row)
      expect(onGo).toHaveBeenLastCalledWith(row.dataset['attention'])
    }
  })
  it('a count of nothing is never a line, and no lines is no strip', () => {
    home({ standing: { ...QUIET, toDeliver: some(1, '2026-09-11') } })
    expect(lines()).toHaveLength(1)
    document.body.innerHTML = ''
    home({ standing: QUIET })
    expect(screen.queryByLabelText('Needs attention')).toBeNull()
  })
})

describe('The eye: amounts covered from whoever is looking (owner, 1 Jan 2027)', () => {
  const standing = { ...QUIET, owed: naira(95_000), owedLate: naira(40_000), received: naira(50_000), receivedToday: naira(20_000) }
  it('covers every one of them, for the eye and the ear, and each still opens its list', async () => {
    const { onGo } = home({ standing })
    await userEvent.click(screen.getByRole('button', { name: 'Hide amounts' }))
    expect(document.body.textContent).not.toMatch(/₦|\d[\d,.]*K/)
    expect(summary()[0]).toBe('Money is overdue.')
    expect(screen.getByLabelText('Owed to you')).toHaveTextContent('Amount hidden')
    await userEvent.click(screen.getByLabelText('Owed to you').querySelector('button') as HTMLElement)
    expect(onGo).toHaveBeenLastCalledWith('owing')

    // Still covered when the app is opened again, until it is asked for.
    document.body.innerHTML = ''
    home({ standing })
    expect(document.body.textContent).not.toContain('₦')
    await userEvent.click(screen.getByRole('button', { name: 'Show amounts' }))
    expect(screen.getByLabelText('Owed to you')).toHaveTextContent('₦95,000.00')
    expect(screen.getByRole('button', { name: 'Hide amounts' })).toBeInTheDocument()
  })
  it.each<[string, Partial<React.ComponentProps<typeof Home>>]>([
    ['nothing owed and nothing in', { standing: QUIET }],
    ['a new account', { standing: { ...QUIET, isNew: true } }],
    ['nothing read yet', { standing, loading: true }],
  ])('is there all the same with %s', async (_what, over) => {
    home(over)
    await userEvent.click(screen.getByRole('button', { name: 'Hide amounts' }))
    if (over.loading !== true) expect(screen.getByText('Amounts will stay hidden here.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Show amounts' }))
    expect(screen.queryByText('Amounts will stay hidden here.')).toBeNull()
  })
  it('covering says nothing of a sum that is nothing', async () => {
    home({ standing: { ...QUIET, owed: naira(5_000) } })
    await userEvent.click(screen.getByRole('button', { name: 'Hide amounts' }))
    expect(screen.getByLabelText('Received this month')).toHaveTextContent('Amount hidden')
    await userEvent.click(screen.getByRole('button', { name: 'Show amounts' }))
  })
})

describe('The two sums (§G, §V)', () => {
  it('are each the way to what they add up, and so is the part that is late or is today’s', async () => {
    const { onGo } = home({ standing: { ...QUIET, owed: naira(95_000), owedLate: naira(40_000), received: naira(50_000), receivedToday: naira(20_000) } })
    const [owed, received] = [screen.getByLabelText('Owed to you'), screen.getByLabelText('Received this month')]
    expect(owed).toHaveTextContent('₦95,000.00')
    expect(owed).toHaveTextContent('₦40,000.00 overdue')
    expect(received).toHaveTextContent('₦20,000.00 today')
    const pressed = []
    for (const button of [...owed.querySelectorAll('button'), ...received.querySelectorAll('button')]) {
      await userEvent.click(button)
      pressed.push(vi.mocked(onGo).mock.lastCall?.[0])
    }
    expect(pressed).toEqual(['owing', 'overdue', 'received', 'receivedToday'])
  })
  it('never adds two currencies together', () => {
    home({ standing: { ...QUIET, owed: new Map([['NGN', NGN(95_000_00)], ['USD', money('USD', 500_00)]]) } })
    expect(screen.getByLabelText('Owed to you')).toHaveTextContent('₦95,000.00')
    expect(screen.getByLabelText('Owed to you')).toHaveTextContent('$500.00')
  })
  it('are not two empty cards when there is nothing owed and nothing in, nor on a new account', () => {
    home({ standing: QUIET })
    expect(screen.queryByLabelText('Owed to you')).toBeNull()
    expect(screen.queryByText(/Nothing/)).toBeNull()
    home({ standing: { ...QUIET, isNew: true } })
    expect(screen.queryByLabelText('Received this month')).toBeNull()
  })
  it('say so when they are not known, and never that it is nothing', () => {
    home({ standing: { ...QUIET, owed: null } })
    expect(screen.getByLabelText('Owed to you')).toHaveTextContent('Not available')
  })
})

it('draws the page before anything is known, and says nothing is clear', () => {
  home({ loading: true, standing: { ...QUIET, unquoted: null, owed: null }, counts: null })
  expect(screen.getByRole('status', { name: /Loading/ })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /^Invoice/ })).toBeInTheDocument()
  expect(screen.queryByText(/All clear|Not available/)).toBeNull()
})

describe('The connectivity pill is truthful (§G, §M)', () => {
  it('says waiting when online with pending work', () => {
    home({ online: true, pendingCount: 3 })
    expect(screen.getByText('Waiting to upload')).toBeInTheDocument()
  })

  it('says where the records are: the account, or this device when there is none', () => {
    home()
    expect(screen.getByText('Saved to your account')).toBeInTheDocument()
    home({}, undefined, true)
    expect(screen.getByText('Saved on this device')).toBeInTheDocument()
  })

  it('never says saved with an account and no connection', () => {
    home({ online: false })
    expect(screen.getByText('No connection')).toBeInTheDocument()
    expect(screen.queryByText(/^Saved/)).toBeNull()
  })
})

describe('Four type tiles, in the active terminology (Rule #5)', () => {
  it('names all four with their counts', () => {
    home()
    expect(screen.getByRole('button', { name: /Waybill/ })).toHaveTextContent('3')
    expect(screen.getByRole('button', { name: /Invoice/ })).toBeInTheDocument()
  })

  it('renames the delivery tile in EN-GB without changing anything else', () => {
    home({}, { locale: 'EN-GB' })
    expect(screen.getByRole('button', { name: /Delivery note/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Waybill/ })).not.toBeInTheDocument()
  })

  it('opens the type page when tapped', async () => {
    const user = userEvent.setup()
    const props = home()
    await user.click(screen.getByRole('button', { name: /Quotation/ }))
    expect(props.onOpenType).toHaveBeenCalledWith('quotation')
  })
})

describe('Voice and Scan are absent until Phase 6 builds them (§N)', () => {
  it('shows no control that would do nothing if tapped', () => {
    home()
    // §N: an unavailable capability is stated plainly, never dressed up. A dead
    // control is worse than one that has not arrived.
    //
    // Anchored on purpose: /voice/i matches the Invoice tile, which is how
    // the first version of this test "passed" a claim it was not making.
    for (const name of [/^Voice$/i, /^Scan$/i, /^Record$/i, /^Dictate$/i]) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument()
    }
  })
})

describe('One page per type, never combined tabs (§G)', () => {
  const rows: ListRow[] = [
    { id: 'd1', reference: 'INV-0001', status: 'overdue', statusLabel: 'Overdue', customerName: 'Okoro & Sons', amount: NGN(145_000_00) },
  ]

  it('heroes the localised type name and count line', () => {
    wrap(<DocumentList type="invoice" rows={rows} onOpen={vi.fn()} onNew={vi.fn()} />)
    // The heading says the plural standing alone; the count line says it
    // inside a sentence, and the two are cased differently on purpose — the
    // catalogue carries both forms because case is part of the word and
    // which part depends on the language (§D).
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Invoices')
    expect(screen.getByText('1 invoice')).toBeInTheDocument()
  })

  it('names the search after the type (§G)', () => {
    wrap(<DocumentList type="waybill" rows={[]} onOpen={vi.fn()} onNew={vi.fn()} />, { locale: 'EN-GB' })
    expect(screen.getByRole('searchbox', { name: /Search Delivery notes/ })).toBeInTheDocument()
  })

  it('shows no amount on a delivery document row (§G, §V)', () => {
    wrap(
      <DocumentList
        type="waybill"
        rows={[{ id: 'w1', reference: 'WAY-0001', status: 'in_transit', statusLabel: 'On its way', customerName: 'Okoro & Sons' }]}
        onOpen={vi.fn()}
        onNew={vi.fn()}
      />,
    )
    expect(screen.getByText('WAY-0001')).toBeInTheDocument()
    expect(screen.queryByText(/₦/)).not.toBeInTheDocument()
  })

  it('shows the amount on a priced row', () => {
    wrap(<DocumentList type="invoice" rows={rows} onOpen={vi.fn()} onNew={vi.fn()} />)
    expect(screen.getByText('₦145,000.00')).toBeInTheDocument()
  })

  it('offers a skeleton before rows arrive and an empty state after', () => {
    const { unmount } = wrap(<DocumentList type="invoice" rows={null} onOpen={vi.fn()} onNew={vi.fn()} />)
    expect(screen.getByRole('status', { name: /loading/i })).toBeInTheDocument()
    unmount()

    wrap(<DocumentList type="invoice" rows={[]} onOpen={vi.fn()} onNew={vi.fn()} />)
    expect(screen.getByText(/nothing here yet/i)).toBeInTheDocument()
  })

  it('carries a FAB labelled with the type, not a bare plus (§F)', () => {
    wrap(<DocumentList type="quotation" rows={[]} onOpen={vi.fn()} onNew={vi.fn()} />)
    expect(screen.getAllByRole('button', { name: '+ New quotation' }).length).toBeGreaterThanOrEqual(1)
  })
})

/**
 * The logo an owner set shows where they set it AND on Home (§G, §E).
 *
 * `HomeScreen` passed no `logoUrl`, with a comment explaining that nothing in
 * the app could resolve an asset id to something an `<img>` loads. That had
 * stopped being true — `SettingsScreen` resolves it in one line — so an owner
 * uploaded a logo, saw it in Settings, and Home went on saying "Tap to add
 * your logo". A stale comment reads as a decision, which is why nobody
 * revisited it.
 */
describe('The logo holder shows the logo (§G)', () => {
  it('renders the image once there is one', () => {
    home({ logoUrl: 'data:image/png;base64,iVBORw0KGgo=' })
    const image = document.querySelector('header img') as HTMLImageElement | null
    expect(image, 'no logo image on Home').not.toBeNull()
    expect(image?.getAttribute('src')).toContain('data:image/png')
  })

  /** And still invites one when there is not — the holder is a way in (§G). */
  it('keeps the invitation when no logo is set', () => {
    home({})
    expect(document.querySelector('header img')).toBeNull()
  })
})

describe('Where Requests is on Home (owner, 31 Dec 2026)', () => {
  it('is straight under the two round controls, and before the four documents', () => {
    home({ onVoice: vi.fn(), onScan: vi.fn(), onOpenRequests: vi.fn(), untreatedRequests: 6 })
    const names = screen.getAllByRole('button').map((each) => each.getAttribute('aria-label') ?? '')
    const at = names.indexOf('Photograph a document')
    expect(names[at - 1]).toBe('Say it out loud')
    expect(names[at + 1]).toMatch(/^6 /)
    expect(names[at + 2]).toMatch(/Invoice/)
  })
})
