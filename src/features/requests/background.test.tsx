/**
 * NOBODY WAITS FOR THE READER (the owner's prompt of 23 Dec 2026).
 *
 * "The request appears the instant you drop the file, with the picture there,
 * and the reading happens quietly behind it while you carry on."
 *
 * The reader here answers only when a test lets it, so everything asserted
 * before that is true WHILE a picture is being read. How many milliseconds any
 * of it takes is `tools/browser/speed.test.ts`, on the real site.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { App } from '../../app/App'
import { DEV_COMPANY_ID, devState } from '../../app/seed'
import { createMemoryRepositories, type MemoryState } from '../../data/repositories'
import type { RequestRecord } from '../../domain/requests/types'

const PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

interface Asked {
  readonly dataUrl: string
  readonly from?: Blob
  readonly again?: boolean
  readonly onProgress?: (fraction: number) => void
  readonly answer: (seen: { text: string; unsure?: boolean }) => void
}
/** The copy of a picture, made at once unless a test holds it back. */
const kept = vi.hoisted(() => ({ when: Promise.resolve('') }))
const reader = vi.hoisted(() => ({ asked: [] as unknown[] }))
const asked = reader.asked as Asked[]

vi.mock('../photos/resize', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../photos/resize')>()),
  shrinkPage: () => kept.when,
  thumbOf: async () => 'data:image/jpeg;base64,dGh1bWI=',
}))
vi.mock('../capture/ports', () => ({
  capturePorts: () => ({
    speech: { availability: () => Promise.resolve({ ok: false, why: 'no_engine' }) },
    text: {
      availability: () => Promise.resolve({ ok: true }),
      readImage: (options: object) =>
        new Promise((resolve) => reader.asked.push({ ...options, answer: (seen: object) => resolve({ partial: false, ...seen }) })),
    },
  }),
}))

function open(path: string, over: (state: MemoryState) => void = () => undefined, state = devState()) {
  const [company] = state.companies
  if (company !== undefined) state.companies[0] = { ...company, name: 'Sola Ventures' }
  over(state)
  const repositories = createMemoryRepositories(state)
  render(<App repositories={repositories} companyId={DEV_COMPANY_ID} router="memory" initialPath={path} />)
  return { state, repositories, saved: () => repositories.requests.list(DEV_COMPANY_ID) }
}

const picture = (name: string): File => new File([name], `${name}.png`, { type: 'image/png' })
const drop = (...files: File[]): void => {
  const event = new Event('drop', { bubbles: true, cancelable: true })
  Object.assign(event, { dataTransfer: { types: ['Files'], files } })
  fireEvent(document.body, event)
}
const heading = (name: string) => screen.findByRole('heading', { name })
const settle = (): Promise<void> => act(() => new Promise<void>((done) => setTimeout(done, 30)))

beforeEach(() => {
  asked.length = 0
  kept.when = Promise.resolve(PIXEL)
})

describe('Guard — the request is there before a word has been read', () => {
  it('opens it at once, numbered and dated and saved, with nothing left of the add sheet', async () => {
    const user = userEvent.setup()
    const { saved } = open('/requests')
    await user.click(await screen.findByRole('button', { name: /New request/ }))
    const input = screen.getByRole('dialog').querySelector<HTMLInputElement>('input[type="file"]')
    await user.upload(input as HTMLInputElement, picture('one'))

    expect(await heading('REQ-0001')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(await screen.findByRole('progressbar')).toBeInTheDocument()
    const [held] = await saved()
    expect(held).toMatchObject({ number: 'REQ-0001', pages: [{ text: '', reading: 'waiting' }] })
    expect(held?.receivedAt).not.toBe('')
    // The picture is kept, and drawn, while it is still being read.
    await waitFor(async () => expect((await saved())[0]?.pages[0]?.assetId).toBeDefined())
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Page 1 of this enquiry' }).querySelector('img')).not.toBeNull(),
    )
  })

  /*
   * The file that was picked is somebody else's: a phone clears its camera and
   * share folders when it likes. Drawn from that, the picture broke later.
   */
  it('draws its own copy, never the file that was picked', async () => {
    // This imitation browser has neither; the real one is tools/browser/pictures.
    const made = vi.fn((_drawn: Blob) => 'blob:held')
    Object.assign(URL, { createObjectURL: made, revokeObjectURL: vi.fn() })
    const { saved } = open('/requests')
    await screen.findByRole('searchbox')
    const file = picture('one')
    drop(file)
    await heading('REQ-0001')
    await waitFor(() => expect(made).toHaveBeenCalled())
    expect(made.mock.calls.some(([drawn]) => drawn === file), 'drawn from the picked file').toBe(false)

    // And once a copy is stored, from that: it is the one still here tomorrow.
    await waitFor(async () => expect((await saved())[0]?.pages[0]?.assetId).toBeDefined())
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Page 1 of this enquiry' }).querySelector('img')?.src,
      ).toMatch(/^data:/),
    )
    Reflect.deleteProperty(URL, 'createObjectURL')
    Reflect.deleteProperty(URL, 'revokeObjectURL')
  })

  it('shows how far it has got, moving, and then the words', async () => {
    const { saved } = open('/requests')
    await screen.findByRole('searchbox')
    drop(picture('one'))
    await heading('REQ-0001')
    await waitFor(() => expect(asked).toHaveLength(1))
    act(() => asked[0]?.onProgress?.(0.2))
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '20')
    act(() => asked[0]?.onProgress?.(0.75))
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '75')
    expect(screen.getByText('Reading… 75%')).toBeInTheDocument()

    asked[0]?.answer({ text: 'Delivery Location: Agbara\nRFQ 80743' })
    await waitFor(() => expect(screen.queryByRole('progressbar')).toBeNull())
    expect(await screen.findByText('Agbara')).toBeInTheDocument()
    expect((await saved())[0]?.pages[0]?.text).toContain('Agbara')
  })
})

describe('Guard — everything else goes on while it reads', () => {
  it('takes a second file, and a third, while the first is still being read', async () => {
    const { saved } = open('/requests')
    await screen.findByRole('searchbox')
    drop(picture('one'))
    await heading('REQ-0001')
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    await screen.findByRole('searchbox')
    drop(picture('two'), picture('three'))
    // Several land on the list, each saying where it has got to.
    await screen.findByRole('button', { name: /^Pages of REQ-0003/ })
    expect((await saved()).map((held) => held.number).sort()).toEqual(['REQ-0001', 'REQ-0002', 'REQ-0003'])
    await waitFor(() => expect(asked).toHaveLength(1))
    expect(screen.getAllByText(/^Next in line|^Reading…/)).toHaveLength(3)

    // Each fills itself in as its turn comes.
    asked[0]?.answer({ text: 'first words' })
    await waitFor(() => expect(asked).toHaveLength(2))
    expect((await saved()).find((held) => held.number === 'REQ-0001')?.pages[0]?.text).toBe('first words')
    asked[1]?.answer({ text: 'second words' })
    await waitFor(() => expect(asked).toHaveLength(3))
  })

  it('takes several from the add sheet, and the sheet is gone', async () => {
    const user = userEvent.setup()
    open('/requests')
    await user.click(await screen.findByRole('button', { name: /New request/ }))
    const input = screen.getByRole('dialog').querySelector<HTMLInputElement>('input[type="file"]')
    await user.upload(input as HTMLInputElement, [picture('one'), picture('two')])
    await screen.findByRole('button', { name: /^Pages of REQ-0002/ })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('fills in a page somebody already has open', async () => {
    let keep: (dataUrl: string) => void = () => undefined
    kept.when = new Promise((done) => (keep = done))
    open('/requests')
    await screen.findByRole('searchbox')
    drop(picture('one'), picture('two'))
    fireEvent.click(await screen.findByRole('button', { name: /^Pages of REQ-0001/ }))
    expect(screen.getByRole('dialog').querySelector('img')).toBeNull()
    keep(PIXEL)
    await waitFor(() => expect(screen.getByRole('dialog').querySelector('img')).toHaveAttribute('src', PIXEL))
  })

  it('asks before the app is closed on a file it has no copy of yet', async () => {
    const closing = (): boolean => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))
    let keep: (dataUrl: string) => void = () => undefined
    kept.when = new Promise((done) => (keep = done))
    open('/requests')
    await screen.findByRole('searchbox')
    expect(closing()).toBe(false)
    drop(picture('one'))
    await heading('REQ-0001')
    expect(closing()).toBe(true)
    keep(PIXEL)
    // Being read is no reason to stay: that is taken up again next time.
    await waitFor(() => expect(closing()).toBe(false))
    await waitFor(() => expect(asked).toHaveLength(1))
  })

  it('goes on reading on another screen, and searching works meanwhile', async () => {
    const user = userEvent.setup()
    const { saved } = open('/requests')
    await screen.findByRole('searchbox')
    drop(picture('one'))
    await heading('REQ-0001')
    await waitFor(() => expect(asked).toHaveLength(1))
    await user.click(screen.getByRole('button', { name: 'Done' }))
    await user.type(await screen.findByRole('searchbox'), 'sprocket')
    // Not found, and it says why it might not have been.
    expect(await screen.findByText('Still being read, so not searched yet: 1.')).toBeInTheDocument()
    asked[0]?.answer({ text: 'one sprocket' })
    // The search that was already typed finds it the moment it is read.
    expect(await screen.findByRole('button', { name: /^REQ-0001/ })).toBeInTheDocument()
    expect((await saved())[0]?.pages[0]?.reading).toBeUndefined()
  })

  it('reads what it was unsure of a second time, after everybody’s first', async () => {
    const { saved } = open('/requests')
    await screen.findByRole('searchbox')
    drop(picture('one'), picture('two'))
    await waitFor(() => expect(asked).toHaveLength(1))
    // The second is kept, and so in line, before the first is through.
    await waitFor(async () => expect((await saved()).every((held) => held.pages[0]?.assetId !== undefined)).toBe(true))
    asked[0]?.answer({ text: 'sprocxet', unsure: true })
    await waitFor(() => expect(asked).toHaveLength(2))
    expect(asked[1]?.again).toBeUndefined()
    asked[1]?.answer({ text: 'two' })
    await waitFor(() => expect(asked).toHaveLength(3))
    expect(asked[2]?.again).toBe(true)
    asked[2]?.answer({ text: 'sprocket' })
    await waitFor(async () => {
      const page = (await saved()).find((held) => held.number === 'REQ-0001')?.pages[0]
      expect(page).toMatchObject({ text: 'sprocxet', also: 'sprocket' })
      expect(page?.unsure).toBeUndefined()
    })
  })

  it('never writes the words read over what a person has typed meanwhile', async () => {
    const user = userEvent.setup()
    const { saved } = open('/requests')
    await screen.findByRole('searchbox')
    drop(picture('one'))
    await heading('REQ-0001')
    await waitFor(() => expect(asked).toHaveLength(1))
    await user.click(screen.getByLabelText('Deliver to'))
    await user.type(screen.getByRole('textbox'), 'My own yard{Enter}')
    asked[0]?.answer({ text: 'Delivery Location: Agbara\nBenin Fabrication Works' })
    await waitFor(async () => expect((await saved())[0]?.pages[0]?.text).toContain('Agbara'))
    expect((await saved())[0]?.deliveryLocation).toBe('My own yard')
  })

  it('asks nothing under somebody’s hands: the question waits for the box to be left', async () => {
    const user = userEvent.setup()
    open('/requests')
    await screen.findByRole('searchbox')
    drop(picture('one'))
    await heading('REQ-0001')
    await waitFor(() => expect(asked).toHaveLength(1))
    await user.click(screen.getByLabelText('Deliver to'))
    await user.type(screen.getByRole('textbox'), 'My yard')
    asked[0]?.answer({ text: 'Benin Fabrication Works\nABC widgets needed' })
    await waitFor(() => expect(screen.queryByRole('progressbar')).toBeNull())
    await settle()
    expect(screen.queryByRole('dialog')).toBeNull()
    await user.keyboard('{Enter}')
    expect(await screen.findByRole('dialog', { name: 'Who is this from?' })).toBeInTheDocument()
  })
})

describe('Guard — a request that goes while it is read, and an app that closes', () => {
  it('leaves nothing behind when the request is deleted first', async () => {
    const { repositories, saved } = open('/requests')
    await screen.findByRole('searchbox')
    drop(picture('one'))
    await heading('REQ-0001')
    await waitFor(() => expect(asked).toHaveLength(1))
    fireEvent.click(screen.getByRole('button', { name: 'Actions' }))
    fireEvent.click(await screen.findByRole('button', { name: /^Delete/ }))
    await waitFor(async () => expect(await saved()).toHaveLength(0))
    asked[0]?.answer({ text: 'too late' })
    await settle()
    expect(await saved()).toHaveLength(0)
    expect((await repositories.assets.list(DEV_COMPANY_ID)).filter((one) => one.kind === 'request_page')).toHaveLength(0)
  })

  it('throws away the copy too, when it went before that was made', async () => {
    let keep: (dataUrl: string) => void = () => undefined
    kept.when = new Promise((done) => (keep = done))
    const { repositories, saved } = open('/requests')
    await screen.findByRole('searchbox')
    drop(picture('one'))
    await heading('REQ-0001')
    fireEvent.click(screen.getByRole('button', { name: 'Actions' }))
    fireEvent.click(await screen.findByRole('button', { name: /^Delete/ }))
    await waitFor(async () => expect(await saved()).toHaveLength(0))
    const store = vi.spyOn(repositories.assets, 'store')
    keep(PIXEL)
    await waitFor(() => expect(store).toHaveBeenCalled())
    await settle()
    expect((await repositories.assets.list(DEV_COMPANY_ID)).filter((one) => one.kind === 'request_page')).toHaveLength(0)
    expect(asked).toHaveLength(0)
  })

  const waiting = (over: Partial<RequestRecord['pages'][number]>) => (state: MemoryState) => {
    state.assets.push({ id: 'as_1', companyId: DEV_COMPANY_ID, kind: 'request_page', dataUrl: PIXEL, createdAt: '2026-12-20' })
    state.requests.push({
      id: 'req_1', companyId: DEV_COMPANY_ID, number: 'REQ-0001', receivedAt: '2026-12-20', changedAt: '2026-12-20',
      lineItems: [], pages: [{ id: 'pg_1', text: '', reading: 'waiting', addedAt: '2026-12-20', ...over }],
    })
  }

  it('takes it up again when the app is next opened', async () => {
    const { saved } = open('/', waiting({ assetId: 'as_1' }))
    await waitFor(() => expect(asked).toHaveLength(1))
    asked[0]?.answer({ text: 'read on the second visit' })
    await waitFor(async () => expect((await saved())[0]?.pages[0]?.text).toBe('read on the second visit'))
  })

  it('says so when it was closed before the picture was kept', async () => {
    const { saved } = open('/requests/req_1', waiting({}))
    await waitFor(async () => expect((await saved())[0]?.pages[0]?.reading).toBe('failed'))
    expect(asked).toHaveLength(0)
    expect(screen.getByText(/could not be read, so a search will not find them/)).toBeInTheDocument()
  })
})
