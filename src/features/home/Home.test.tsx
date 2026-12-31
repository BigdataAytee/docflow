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
import { Home } from './Home'

const NGN = (m: number) => money('NGN', m)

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
    awaiting: 0,
    onOpenAwaiting: () => {},
    outstanding: new Map([['NGN', NGN(95_000_00)]]),
    received: new Map([['NGN', NGN(50_000_00)]]),
    counts: { invoice: 4, quotation: 2, receipt: 1, waybill: 3 },
    attention: [],
    onOpenType: vi.fn(),
    onOpenDocument: vi.fn(),
    onSearch: vi.fn(),
    ...over,
  }
  wrap(<Home {...props} />, profile, isDemo)
  return props
}

describe('Money owed and goods owed side by side, currencies apart (§G, §V, the owner)', () => {
  it('shows outstanding and received this month', () => {
    home()
    expect(screen.getByLabelText('Outstanding')).toHaveTextContent('₦95,000.00')
    expect(screen.getByLabelText('Received this month')).toHaveTextContent('₦50,000.00')
  })

  it('lists each currency on its own line rather than summing (§G)', () => {
    home({
      outstanding: new Map([
        ['NGN', NGN(95_000_00)],
        ['USD', money('USD', 500_00)],
      ]),
    })
    const card = screen.getByLabelText('Outstanding')
    expect(card).toHaveTextContent('₦95,000.00')
    expect(card).toHaveTextContent('$500.00')
  })

  it('counts the orders with goods still to go, and is the way to them', async () => {
    const onOpenAwaiting = vi.fn()
    home({ awaiting: 3, onOpenAwaiting })
    const card = screen.getByRole('button', { name: 'Awaiting delivery: 3 orders with goods still to go' })
    expect(card).toHaveTextContent('3')
    // Beside the money owed: the same row.
    expect(card.parentElement).toBe(screen.getByLabelText('Outstanding').parentElement)
    await userEvent.click(card)
    expect(onOpenAwaiting).toHaveBeenCalled()
  })

  it('says nothing waiting rather than a bare zero', () => {
    home({ awaiting: 0 })
    expect(screen.getByRole('button', { name: 'Awaiting delivery: Nothing waiting' })).toBeInTheDocument()
  })

  it('says nothing owed rather than showing a bare zero', () => {
    home({ outstanding: new Map(), received: new Map() })
    expect(screen.getByLabelText('Outstanding')).toHaveTextContent('Nothing owed')
  })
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

describe('Needs attention (§G)', () => {
  it('offers Chase on an overdue invoice and Sign on a delivery', () => {
    home({
      attention: [
        { documentId: 'i1', kind: 'overdue', amount: NGN(95_000_00) },
        { documentId: 'w1', kind: 'in_transit' },
      ],
    })
    expect(screen.getByText('Chase')).toBeInTheDocument()
    expect(screen.getByText('Sign')).toBeInTheDocument()
    expect(screen.getByText('Overdue · ₦95,000.00')).toBeInTheDocument()
  })

  it('is absent entirely when nothing wants doing', () => {
    home({ attention: [] })
    expect(screen.queryByLabelText('Needs attention')).not.toBeInTheDocument()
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
