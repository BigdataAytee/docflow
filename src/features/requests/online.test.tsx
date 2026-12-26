/**
 * GOOGLE FIRST, THIS DEVICE WHEN IT CANNOT (the owner's decision, 23 Dec 2026).
 *
 * Through the whole app, with only the two readers pretended: what is dropped
 * in, which of them is asked, and what is on the request afterwards.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

import { App } from '../../app/App'
import { DEV_COMPANY_ID, devState } from '../../app/seed'
import { NotReadOnline, type PictureReader } from '../../data/pictureReader'
import { createMemoryRepositories } from '../../data/repositories'
import { connectReader, enquiryReader, sendingSize, setReadsOnline, willReadOnline } from '../capture/online'

const PIXEL = 'data:image/jpeg;base64,/9j/4AAQ'
const device = vi.hoisted(() => ({ read: vi.fn(), warm: vi.fn() }))

vi.mock('../photos/resize', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../photos/resize')>()),
  pageCopy: async () => ({ dataUrl: PIXEL, thumb: PIXEL, smaller: true }),
}))
vi.mock('../../web/draw', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../web/draw')>()),
  openPicture: async () => ({ size: { width: 4000, height: 3000 }, make: async () => [PIXEL], close: () => undefined }),
}))
vi.mock('../capture/ports', () => ({
  capturePorts: () => ({
    speech: { availability: () => Promise.resolve({ ok: false, why: 'no_engine' }) },
    text: { availability: () => Promise.resolve({ ok: true }), readImage: device.read, warm: device.warm },
  }),
}))

const read = vi.fn<PictureReader['read']>()
const used = vi.fn<PictureReader['used']>()
const turn = vi.fn<PictureReader['turn']>()

function open(path: string) {
  const state = devState()
  const [company] = state.companies
  if (company !== undefined) state.companies[0] = { ...company, name: 'Sola Ventures' }
  const repositories = createMemoryRepositories(state)
  render(<App repositories={repositories} companyId={DEV_COMPANY_ID} router="memory" initialPath={path} />)
  return () => repositories.requests.list(DEV_COMPANY_ID)
}
function drop(...names: string[]): void {
  const files = names.map((name) => new File([name], `${name}.jpg`, { type: 'image/jpeg' }))
  const event = new Event('drop', { bubbles: true, cancelable: true })
  Object.assign(event, { dataTransfer: { types: ['Files'], files } })
  fireEvent(document.body, event)
}

beforeEach(() => {
  read.mockReset().mockResolvedValue({ text: '20 bags of cement\nDeliver to Apapa', words: [], sure: 0.9 })
  used.mockReset().mockResolvedValue({ ready: true, used: 132, limit: 1000 })
  device.read.mockReset().mockResolvedValue({ text: 'read on this device', partial: false })
  device.warm.mockReset()
  connectReader(null)
  connectReader({ read, used, turn })
})
afterEach(() => {
  setReadsOnline(true)
  connectReader(null)
  vi.unstubAllGlobals()
})

describe('Guard — a handwritten photo is read online and comes back as words', () => {
  it('fills the request in from what Google saw, and never wakes the reader here', async () => {
    const saved = open('/requests')
    await screen.findByRole('searchbox')
    drop('note')
    await waitFor(async () => expect((await saved())[0]?.pages[0]?.text).toContain('20 bags of cement'))
    expect((await saved())[0]).toMatchObject({ deliveryLocation: 'Apapa' })
    expect((await saved())[0]?.pages[0]?.reading).toBeUndefined()
    expect(read).toHaveBeenCalledTimes(1)
    expect(device.read).not.toHaveBeenCalled()
    expect(device.warm, 'megabytes woken for nothing').not.toHaveBeenCalled()
  })

  it('reads several at once, because a server does not mind', async () => {
    read.mockReturnValue(new Promise(() => undefined))
    open('/requests')
    await screen.findByRole('searchbox')
    drop('one', 'two', 'three')
    await waitFor(() => expect(read).toHaveBeenCalledTimes(3))
  })
})

describe('Guard — without a key, a connection or any left, it is read here and nothing is said', () => {
  it.each(['no_key', 'spent', 'unreachable', 'failed'])('goes on when the answer is %s', async (reason) => {
    read.mockRejectedValue(new NotReadOnline(reason))
    const saved = open('/requests')
    await screen.findByRole('searchbox')
    drop('one', 'two')
    await waitFor(async () => {
      const all = await saved()
      expect(all).toHaveLength(2)
      expect(all.every((held) => held.pages[0]?.text === 'read on this device')).toBe(true)
    })
    expect(screen.queryByRole('alert')).toBeNull()
    // Not asked again for the next one: it would only wait to be told the same.
    const asked = read.mock.calls.length
    drop('three')
    await waitFor(async () => expect((await saved()).filter((held) => held.pages[0]?.text !== '')).toHaveLength(3))
    expect(read).toHaveBeenCalledTimes(asked)
  })

  it('offers typing it in when neither can', async () => {
    read.mockRejectedValue(new NotReadOnline('no_key'))
    device.read.mockRejectedValue(new Error('no engine'))
    open('/requests')
    await screen.findByRole('searchbox')
    drop('one')
    expect(await screen.findByText(/its words could not be read/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Type the details in myself' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Try reading it again' })).toBeInTheDocument()
  })

  it('does not wait for Google for ever', async () => {
    vi.useFakeTimers()
    let told: AbortSignal | undefined
    read.mockImplementation((_picture, signal) => {
      told = signal
      return new Promise(() => undefined)
    })
    const seen = enquiryReader.readImage({ dataUrl: PIXEL })
    await vi.advanceTimersByTimeAsync(12_000)
    vi.useRealTimers()
    expect((await seen).text).toBe('read on this device')
    expect(told?.aborted, 'still sending').toBe(true)
  })

  it('asks nobody when there is no signal, no account, or it is switched off', async () => {
    vi.stubGlobal('navigator', { ...navigator, onLine: false })
    expect(willReadOnline()).toBe(false)
    vi.unstubAllGlobals()
    expect(willReadOnline()).toBe(true)
    setReadsOnline(false)
    expect(willReadOnline()).toBe(false)
    setReadsOnline(true)
    connectReader(null)
    expect(willReadOnline()).toBe(false)
  })
})

describe('what is sent', () => {
  it('is a camera photo made small, and a long screenshot still wide enough to read', () => {
    const { width, height } = sendingSize({ width: 4000, height: 3000 })
    expect(width * height).toBeLessThan(1_600_000)
    expect(sendingSize({ width: 1080, height: 9000 }).width).toBe(900)
    expect(sendingSize({ width: 600, height: 400 })).toEqual({ width: 600, height: 400 })
  })
})

describe('Settings shows how many are used', () => {
  it('counts them, and the switch really stops the sending', async () => {
    open('/settings/data')
    expect(await screen.findByText('132 of 1,000 free readings used this month')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('switch', { name: 'Read pictures online' }))
    expect(screen.getByRole('switch', { name: 'Read pictures online' })).toHaveAttribute('aria-checked', 'false')
    expect((await enquiryReader.readImage({ dataUrl: PIXEL })).text).toBe('read on this device')
    expect(read).not.toHaveBeenCalled()
  })

  it('lets the owner answer for everybody, and leaves the rest nothing to switch', async () => {
    used.mockResolvedValue({ ready: true, on: true, owner: true, used: 3, limit: 1000 })
    turn.mockResolvedValue({ ready: true, on: false, owner: true, used: 3, limit: 1000 })
    open('/settings/data')
    const all = await screen.findByRole('switch', { name: 'For everyone in the business' })
    fireEvent.click(all)
    await waitFor(() => expect(all).toHaveAttribute('aria-checked', 'false'))
    expect(turn).toHaveBeenCalledWith(false)
    expect(screen.queryByRole('switch', { name: 'Read pictures online' })).toBeNull()
    // And this phone knows at once, without a picture being refused first.
    await enquiryReader.readImage({ dataUrl: PIXEL })
    expect(read).not.toHaveBeenCalled()
    cleanup()
    used.mockResolvedValue({ ready: true, on: false, owner: false, used: 3, limit: 1000 })
    open('/settings/data')
    expect(await screen.findByText(/The owner has switched this off/)).toBeInTheDocument()
    expect(screen.queryByRole('switch', { name: /pictures online|everyone/ })).toBeNull()
  })

  it('says so when they are gone, and is not there with nothing to switch', async () => {
    used.mockResolvedValue({ ready: true, used: 1000, limit: 1000 })
    open('/settings/data')
    expect(await screen.findByText(/All 1,000 free readings are used/)).toBeInTheDocument()
  })

  it.each([
    ['there is no key', () => used.mockResolvedValue({ ready: false, used: 0, limit: 1000 })],
    ['there is no account', () => connectReader(null)],
  ])('is not there when %s', async (_why, set) => {
    set()
    open('/settings/data')
    await screen.findByText('Storage on this device')
    await new Promise((done) => setTimeout(done, 30))
    expect(screen.queryByRole('switch', { name: 'Read pictures online' })).toBeNull()
  })
})
