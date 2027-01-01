/**
 * ANY ONE TABLE MAY FAIL, AND IT COSTS ITSELF.
 *
 * The enquiries' table was not in the database yet, and nobody could see their
 * invoices. So every part is broken here in turn, on every screen: the ones
 * that stand on it say what is missing, and every other one works.
 *
 * `REPOSITORY` is checked by the compiler, so a new part cannot be left out.
 */
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { type MemoryState, type Repositories, createMemoryRepositories } from '../data/repositories'
import { quantity } from '../domain/documents/types'
import { stringsFor } from '../domain/locale/data/strings'
import { money } from '../domain/money/money'
import { App } from './App'
import { CompanyProvider } from './context'
import { DEV_COMPANY_ID, devState } from './seed'
import { AppDataProvider, PARTS, type Part, useAppData } from './store'
import { ScreenGuard } from './Unavailable'

const words = stringsFor('en')
const REPOSITORY: Readonly<Record<Part, keyof Repositories>> = {
  company: 'companies', customers: 'customers', documents: 'documents', payments: 'payments',
  items: 'items', expenses: 'expenses', shares: 'shares', creditNotes: 'credits',
  assets: 'assets', requests: 'requests', recurrences: 'recurrences',
}
/** What each screen cannot be without, then what it carries on without. */
const MONEY: readonly Part[] = ['documents', 'payments', 'creditNotes']
interface Screen {
  readonly at: string
  readonly shows: string | RegExp
  readonly on: readonly Part[]
  readonly also?: readonly Part[]
}
const SCREENS: readonly Screen[] = [
  { at: '/list/invoice', shows: 'INV-0042', on: ['documents'], also: ['company', 'customers', 'payments', 'creditNotes'] },
  { at: '/list/quotation', shows: 'QUO-0007', on: ['documents'], also: ['company', 'customers'] },
  { at: '/list/waybill', shows: 'WAY-0003', on: ['documents'], also: ['company', 'customers'] },
  { at: '/customers', shows: 'Ade Stores', on: ['customers'], also: MONEY },
  { at: '/customers/cus_1', shows: 'Ade Stores', on: ['customers'], also: MONEY },
  { at: '/customers/cus_1/statement/NGN', shows: /Statement/, on: [...MONEY, 'customers', 'company'] },
  { at: '/analytics', shows: 'Your business', on: [...MONEY, 'expenses', 'company'], also: ['customers', 'assets'] },
  { at: '/requests', shows: 'REQ-0001', on: ['requests'], also: ['documents', 'customers'] },
  { at: '/requests/req_1', shows: 'REQ-0001', on: ['requests'], also: ['documents', 'customers', 'company'] },
  { at: '/requests?tab=po', shows: 'PO 4411', on: ['requests'], also: ['documents', 'customers'] },
  { at: '/requests/req_po', shows: 'PO 4411', on: ['requests'], also: ['documents', 'customers', 'company'] },
  { at: '/jobs', shows: /PO 4411/, on: ['requests', 'documents'], also: ['customers', 'company'] },
  { at: '/received', shows: words.home.receivedThisMonth, on: ['payments'], also: ['customers', 'documents'] },
  { at: '/deliveries', shows: /INV-0042/, on: ['documents'], also: ['customers'] },
  { at: '/doc/doc_inv', shows: 'INV-0042', on: ['documents', 'company'], also: ['customers', 'assets', 'payments', 'creditNotes'] },
  { at: '/doc/doc_quo', shows: 'QUO-0007', on: ['documents', 'company'], also: ['customers', 'assets'] },
  { at: '/doc/doc_way', shows: 'WAY-0003', on: ['documents', 'company'], also: ['customers', 'assets'] },
  { at: '/edit/doc_draft', shows: /Details/, on: ['company', 'documents', 'customers'], also: ['assets', 'items'] },
  { at: '/new/receipt', shows: /Payment towards/, on: ['company', 'customers', ...MONEY] },
  { at: '/settings', shows: 'Settings', on: [] },
  { at: '/settings/company', shows: /Business name|Company name/, on: ['company'] },
  { at: '/settings/items', shows: 'Bags of cement', on: ['items'] },
  { at: '/settings/data', shows: 'Back up all my records', on: [] },
]

const NGN = (minor: number) => money('NGN', minor)
const labels = (printedTitle: string) => ({ printedTitle, partyLabel: 'To', signatureCaption: 'Signature', language: 'en' })
const paper = (id: string, type: 'invoice' | 'quotation' | 'waybill', reference: string | null) => ({
  id, companyId: DEV_COMPANY_ID, type, status: reference === null ? ('draft' as const) : ('issued' as const),
  customerId: 'cus_1', currency: 'NGN' as const,
  lineItems: [{ id: `${id}_1`, description: 'Roofing sheets', quantityMilli: quantity(1), unitPriceMinor: 145_000_00, taxable: false }],
  issueDate: '2026-09-01', issuedReference: reference,
  frozenLabels: reference === null ? null : labels(type.toUpperCase()), totalMinor: type === 'waybill' ? 0 : 145_000_00,
})

function business(): MemoryState {
  const state = devState()
  const [company] = state.companies
  if (company !== undefined) state.companies[0] = { ...company, name: 'Sola Ventures' }
  state.customers.push({ id: 'cus_1', companyId: DEV_COMPANY_ID, kind: 'company', name: 'Ade Stores', labels: [] })
  state.documents.push(
    { ...paper('doc_inv', 'invoice', 'INV-0042'), dueDate: '2026-09-04' },
    paper('doc_quo', 'quotation', 'QUO-0007'), paper('doc_way', 'waybill', 'WAY-0003'), paper('doc_draft', 'quotation', null),
  )
  // Paid in full: asking for it again is what a lost payments table would do.
  state.payments.push({
    id: 'pay_1', customerId: 'cus_1', amount: NGN(145_000_00), paidAt: new Date().toISOString(), method: 'bank_transfer', source: 'manual',
    allocations: [{ id: 'al_1', paymentId: 'pay_1', invoiceId: 'doc_inv', amount: NGN(145_000_00) }],
  } as MemoryState['payments'][number])
  state.requests.push({
    id: 'req_1', companyId: DEV_COMPANY_ID, number: 'REQ-0001', receivedAt: '2026-09-01', changedAt: '2026-09-01T09:00:00Z',
    quotationId: 'doc_quo', lineItems: [], pages: [],
  })
  state.requests.push({
    id: 'req_po', companyId: DEV_COMPANY_ID, number: 'REQ-0002', receivedAt: '2026-09-02', changedAt: '2026-09-02T09:00:00Z',
    lineItems: [], pages: [{ id: 'pg_po', text: 'PO No: 4411, your ref QUO-0007', order: {}, addedAt: '2026-09-02T09:00:00Z' }],
  })
  state.items.push({ id: 'it_1', companyId: DEV_COMPANY_ID, name: 'Bags of cement', timesUsed: 1 })
  return state
}

const refuses = () => Promise.reject(new Error("Could not find the table 'public.it' in the schema cache"))
const neverAnswers = () => new Promise<never>(() => undefined)
const without = (part: Part | null, how: () => Promise<never> = refuses): Repositories => {
  const whole = createMemoryRepositories(business())
  return part === null ? whole : { ...whole, [REPOSITORY[part]]: new Proxy({}, { get: () => how }) }
}
const open = (repositories: Repositories, at: string) =>
  render(<App repositories={repositories} companyId={DEV_COMPANY_ID} router="memory" initialPath={at} />)
const isLost = (part: Part, partly: boolean) => (_: string, node: Element | null): boolean =>
  node?.getAttribute('role') === 'status' &&
  (node.textContent ?? '').includes((partly ? words.unavailable.partly : words.unavailable.title).split('{what}')[0] ?? '') &&
  (node.textContent ?? '').includes(words.unavailable.parts[part])

beforeEach(() => void vi.spyOn(console, 'warn').mockImplementation(() => undefined))
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('With any one table failing', () => {
  describe.each([null, ...PARTS])('%s', (part) => {
    it.each(SCREENS)('$at', async ({ at, shows, on, also = [] }) => {
      open(without(part), at)
      if (part !== null && on.includes(part)) {
        expect(await screen.findByText(isLost(part, false))).toBeInTheDocument()
        expect(screen.getAllByRole('button', { name: words.common.retry }).length).toBeGreaterThan(0)
        return
      }
      expect((await screen.findAllByText(shows)).length).toBeGreaterThan(0)
      if (part !== null && also.includes(part)) expect(screen.getByText(isLost(part, true))).toBeInTheDocument()
      else expect(screen.queryByRole('button', { name: words.common.retry })).toBeNull()
      expect(screen.queryByText(words.nav.somethingWrong)).toBeNull()
      expect(screen.queryByText(words.unavailable.broken)).toBeNull()
    })

    it('Home, each of its sections', async () => {
      open(without(part), '/')
      const home = await screen.findByText(words.home.outstanding)
      expect(home).toBeInTheDocument()
      const lost = (...parts: Part[]) => part !== null && parts.includes(part)
      const { figure } = words.unavailable
      const said = (label: string) => within((screen.getByText(label).closest('button, div') as HTMLElement).parentElement as HTMLElement).queryAllByText(figure).length > 0
      expect(said(words.home.outstanding), 'outstanding').toBe(lost(...MONEY) || lost('payments'))
      const tile = document.querySelector('[data-type-card="invoice"]')
      expect(tile?.getAttribute('aria-label')?.includes(figure), 'counts').toBe(lost('documents'))
      const requests = document.querySelector('[data-requests-card]')
      expect(requests?.textContent?.includes(figure), 'requests').toBe(lost('requests', 'documents'))
      // Paid, so it is never on the list of what wants attention, known or not.
      expect(screen.queryByText('INV-0042')).toBeNull()
      if (part !== null && part !== 'recurrences') expect(screen.getByText(isLost(part, true))).toBeInTheDocument()
      else expect(screen.queryByRole('button', { name: words.common.retry })).toBeNull()
    })
  })
})

describe('What nobody could read is never said', () => {
  it.each(['payments', 'creditNotes'] as const)('without %s, no invoice is owed on and none can be paid', async (part) => {
    open(without(part), '/list/invoice')
    await screen.findByText('INV-0042')
    expect(screen.queryByRole('button', { name: /Record payment/ })).toBeNull()
    cleanup()
    open(without(part), '/doc/doc_inv')
    await screen.findByText(isLost(part, true))
    expect(screen.queryByRole('button', { name: /Record payment|Share/ })).toBeNull()
    cleanup()
    open(without(part), '/customers/cus_1')
    await screen.findByText(isLost(part, true))
    expect(screen.queryByText(words.customers.settled)).toBeNull()
    cleanup()
    open(without(part), '/customers')
    await screen.findByText('Ade Stores')
    expect(screen.queryByText(words.customers.settled)).toBeNull()
  })

  it('a business with nothing made yet is not asked to set itself up again', async () => {
    globalThis.localStorage?.removeItem('docflow.onboarded')
    const state = business()
    state.documents.length = 0
    open({ ...createMemoryRepositories(state), companies: without('company').companies }, '/')
    expect(await screen.findByText(words.home.outstanding)).toBeInTheDocument()
    expect(screen.getByText(isLost('company', true))).toBeInTheDocument()
  })

  it('a request is not called unanswered when the quotations are not there to look at', async () => {
    open(without('documents'), '/requests')
    await screen.findAllByText('REQ-0001')
    expect(screen.queryByText(words.requests.notQuoted)).toBeNull()
  })
})

describe('Getting it back', () => {
  it('shows everything after Try again, once the table is there', async () => {
    const repositories = without(null)
    const { list } = repositories.requests
    const spy = vi.spyOn(repositories.requests, 'list').mockImplementation(refuses)
    open(repositories, '/requests')
    await screen.findByText(isLost('requests', false))
    spy.mockImplementation(list)
    await userEvent.click(screen.getByRole('button', { name: words.common.retry }))
    expect((await screen.findAllByText('REQ-0001')).length).toBeGreaterThan(0)
    expect(screen.queryByText(isLost('requests', false))).toBeNull()
  })

  it('keeps what is on the screen when looking again fails', async () => {
    const repositories = without(null)
    open(repositories, '/list/invoice')
    await screen.findByText('INV-0042')
    vi.spyOn(repositories.documents, 'listByType').mockImplementation(refuses)
    const looked = vi.spyOn(repositories.payments, 'listForCompany').mockImplementation(refuses)
    window.dispatchEvent(new Event('focus'))
    await waitFor(() => expect(looked).toHaveBeenCalled())
    await act(async () => undefined)
    expect(screen.getByText('INV-0042')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: words.common.retry })).toBeNull()
  })

  it('does not wait for ever for a table that never answers', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    open(without('requests', neverAnswers), '/list/invoice')
    await act(async () => void (await vi.advanceTimersByTimeAsync(21_000)))
    expect(await screen.findByText('INV-0042')).toBeInTheDocument()
  })

  it('says so for the whole app only when nothing could be read, with a way to try again', async () => {
    const whole = without(null)
    const none = Object.fromEntries(Object.keys(whole).map((name) => [name, new Proxy({}, { get: () => refuses })])) as unknown as Repositories
    open({ ...none, publicPages: false }, '/')
    expect(await screen.findByText(words.nav.somethingWrong)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: words.common.retry })).toBeInTheDocument()
  })
})

describe('After something is written', () => {
  function Probe() {
    const { loading, missing, payments, actions } = useAppData()
    return loading ? null : (
      <button type="button" onClick={() => void actions.reversePayment('pay_1', 'Typed twice').catch(() => undefined)}>
        {`${payments.length} payments, missing: ${missing.join()}`}
      </button>
    )
  }
  it('does not go on showing the money from before it', async () => {
    const repositories = without(null)
    render(
      <CompanyProvider companyId={DEV_COMPANY_ID} repositories={repositories} profile={{ locale: 'EN-NG' }} language="en">
        <AppDataProvider><Probe /></AppDataProvider>
      </CompanyProvider>,
    )
    const button = await screen.findByText('1 payments, missing:')
    vi.spyOn(repositories.payments, 'listForCompany').mockImplementation(refuses)
    await userEvent.click(button)
    expect(await screen.findByText('1 payments, missing: payments')).toBeInTheDocument()
  })
})

describe('A screen that breaks while it is drawn', () => {
  it('says so in its own place, and the next screen is not touched by it', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const Broken = () => {
      throw new Error('drawn wrong')
    }
    render(
      <MemoryRouter initialEntries={['/broken']}>
        <CompanyProvider companyId={DEV_COMPANY_ID} repositories={without(null)} profile={{ locale: 'EN-NG' }} language="en">
          <Link to="/fine">next</Link>
          <ScreenGuard><Routes><Route path="/broken" element={<Broken />} /><Route path="/fine" element={<p>fine</p>} /></Routes></ScreenGuard>
        </CompanyProvider>
      </MemoryRouter>,
    )
    expect(await screen.findByText(words.unavailable.broken)).toBeInTheDocument()
    await userEvent.click(screen.getByText('next'))
    expect(await screen.findByText('fine')).toBeInTheDocument()
  })
})

it.each(['documents', 'requests'] as const)('asks for no job to be done while the %s are not known', async (part) => {
  open(without(part), '/')
  await screen.findByRole('searchbox')
  await screen.findByText(isLost(part, true))
  expect(document.querySelector('[data-jobs-count]')).toBeNull()
  expect(screen.queryByRole('region', { name: 'Jobs to do' })).toBeNull()
})
