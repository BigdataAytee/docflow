/** The app over a poor connection: opened on what was read last, honest about how old it is. */
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'

import { type Customer, type Last, type Repositories, createMemoryRepositories, emptyState } from '../data/repositories'
import { near } from '../data/near'
import { CompanyProvider } from './context'
import { NearNotice } from './NearNotice'
import { NotHere } from './Unavailable'
import { type AppStore, AppDataProvider, PARTS, useAppData } from './store'

const CO = 'co_1'
const customer = (name: string) => ({ id: `c_${name}`, companyId: CO, kind: 'person' as const, name, labels: [] })
const company = { id: CO, name: 'Sola Ventures', localeRegion: 'NG', localeLanguage: 'en', currency: 'NGN', numberingPrefixes: {}, bankFields: {}, enabledPaymentMethods: [] } as never
const all = (over: Record<string, unknown>): Last => ({ at: '2026-12-27T10:05:00', parts: { ...Object.fromEntries(PARTS.map((part) => [part, []])), company, ...over } })

let store: AppStore
function Probe() {
  store = useAppData()
  return <p>{store.loading ? 'loading' : store.customers.map(({ name }) => name).join(',') || 'nobody'}</p>
}

function open(last: Last | null, change: (under: Repositories) => Partial<Repositories> = () => ({}), more: ReactNode = null) {
  const state = emptyState()
  state.companies.push(company)
  const memory = createMemoryRepositories(state)
  const put = vi.fn(async () => undefined)
  const app = near({ ...memory, ...change(memory) }, { last: async () => last, put, clear: async () => undefined })
  render(
    <MemoryRouter>
      <CompanyProvider companyId={CO} repositories={app} profile={{ locale: 'EN-NG' }}>
        <AppDataProvider>
          <NearNotice />
          <Probe />
          {more}
        </AppDataProvider>
      </CompanyProvider>
    </MemoryRouter>,
  )
  return { state, put, app }
}
const nobodyAnswers = (): Promise<never> => Promise.reject(new Error('down for repairs'))
/** Every list refused, so that not one part is read. */
const unplugged = (under: Repositories): Partial<Repositories> =>
  Object.fromEntries(Object.entries(under).map(([name, group]) => [name, typeof group === 'object' ? new Proxy(group as object, { get: (target, method) => (typeof Reflect.get(target, method) === 'function' ? nobodyAnswers : Reflect.get(target, method)) }) : group]))

beforeEach(() => {
  localStorage.clear()
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
})

describe('opened on what was read last', () => {
  it('shows it before the server has answered, and then what the server says', async () => {
    let answer = (_: never[]): void => undefined
    const { put } = open(all({ customers: [customer('Ada')] }), (under) => ({ customers: { ...under.customers, list: () => new Promise((done) => (answer = done as never)) } }))
    expect(await screen.findByText('Ada')).toBeInTheDocument()
    expect(store.asOf).toBe('2026-12-27T10:05:00')
    await act(async () => answer([customer('Bola')] as never[]))
    expect(await screen.findByText('Bola')).toBeInTheDocument()
    expect(store.asOf).toBeNull()
    await waitFor(() => expect(put).toHaveBeenCalledWith(CO, expect.objectContaining({ customers: [customer('Bola')] })), { timeout: 3_000 })
  })

  it('says how old it is when nobody answers, and keeps it', async () => {
    const { put } = open(all({ customers: [customer('Ada')] }), unplugged)
    expect(await screen.findByText(/as they were on .*2026.*10:05/)).toBeInTheDocument()
    expect(screen.getByText('Ada')).toBeInTheDocument()
    expect(store.error).toBeNull()
    expect(put).not.toHaveBeenCalled()
  })

  it('shows nothing of one part that could not be read, however lately it was', async () => {
    const paid = { id: 'p1' }
    open(all({ payments: [paid] }), (under) => ({ payments: { ...under.payments, listForCompany: () => Promise.reject(new Error("Could not find the table 'public.payments'")) } }))
    await waitFor(() => expect(store.missing).toContain('payments'))
    expect(store.asOf).toBeNull()
  })

  it('does not say that something newer is not there, until the account has', async () => {
    let answer = (_: never[]): void => undefined
    open(all({}), (under) => ({ customers: { ...under.customers, list: () => new Promise((done) => (answer = done as never)) } }), <NotHere>gone</NotHere>)
    await waitFor(() => expect(store.asOf).not.toBeNull())
    expect(screen.queryByText('gone')).toBeNull()
    await act(async () => answer([]))
    expect(await screen.findByText('gone')).toBeInTheDocument()
  })

  it('says so for a part the copy never had', async () => {
    const { parts } = all({})
    open({ at: '2026-12-27T10:05:00', parts: Object.fromEntries(Object.entries(parts).filter(([part]) => part !== 'payments')) }, (under) => ({ customers: { ...under.customers, list: () => new Promise(() => undefined) } }))
    await waitFor(() => expect(store.loading).toBe(false))
    expect(store.missing).toEqual(['payments'])
  })
})

describe('a change', () => {
  const settled = async (): Promise<void> => waitFor(() => expect(store.asOf === null && !store.loading).toBe(true))

  it('is on the screen before the server has heard of it', async () => {
    open(null, (under) => ({ customers: { ...under.customers, create: () => new Promise(() => undefined) } }))
    await settled()
    await act(async () => void (await store.actions.addCustomer({ kind: 'person', name: 'Ada', labels: [] })))
    expect(screen.getByText('Ada')).toBeInTheDocument()
  })

  it('refused, is taken off, said in words, and tried again or let go', async () => {
    const create = vi.fn(() => Promise.reject(new Error('value too long')))
    open(null, (under) => ({ customers: { ...under.customers, create } }))
    await settled()
    await act(async () => void (await store.actions.addCustomer({ kind: 'person', name: 'Ada', labels: [] })))
    expect(await screen.findByRole('alert')).toHaveTextContent('not accepted, so it is not in your account: customers')
    expect(await screen.findByText('nobody')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(create).toHaveBeenCalledTimes(2))
    await userEvent.click(await screen.findByRole('button', { name: 'Leave it out' }))
    await userEvent.click(screen.getByRole('button', { name: 'Tap again to leave it out' }))
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
  })

  it('made while a list is being read is not lost to it', async () => {
    let answer = (): void => undefined
    let times = 0
    const account: Customer[] = []
    open(all({}), (under) => ({
      customers: { ...under.customers, create: async (row, ctx) => (account.push({ ...row, id: ctx.id ?? '' }), account[0] as Customer), list: () => ((times += 1) === 1 ? new Promise((done) => (answer = () => done([]))) : Promise.resolve([...account])) },
    }))
    await waitFor(() => expect(store.loading).toBe(false))
    await act(async () => void (await store.actions.addCustomer({ kind: 'person', name: 'Ada', labels: [] })))
    await act(async () => answer())
    await settled()
    expect(screen.getByText('Ada')).toBeInTheDocument()
  })

  it('that is money is not shown as done until the server says it is', async () => {
    open(null, (under) => ({ payments: { ...under.payments, record: () => new Promise(() => undefined) } }))
    await settled()
    let done = false
    void store.actions.recordPayment({} as never).then(() => (done = true))
    await act(async () => void (await new Promise((next) => setTimeout(next, 50))))
    expect(done).toBe(false)
    expect(store.payments).toEqual([])
  })
})
