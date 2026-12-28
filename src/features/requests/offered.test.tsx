/**
 * WHAT A PICTURE ASKS FOR IS OFFERED, NEVER SAVED (owner, 27 Dec 2026).
 *
 * Through the whole app, with only the two readers pretended: the one online
 * that names the details, and the one here that makes the searchable words.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

import { App } from '../../app/App'
import { DEV_COMPANY_ID, devState } from '../../app/seed'
import { NotReadOnline, type PictureReader } from '../../data/pictureReader'
import { createMemoryRepositories } from '../../data/repositories'
import { businessReads, connectReader, notNow, seenOn, sendingSize, setReadsOnline } from '../capture/online'
import { detailsFrom, inWords } from './details'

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
const standing = vi.fn<PictureReader['standing']>()
const turn = vi.fn<PictureReader['turn']>()
const SAID = {
  buyer: 'Kano Flour Mills',
  reference: 'RFQ 80600',
  deadline: '24 December 2026',
  lines: [
    { itemNumber: '32A66-10101', description: 'STARTER MOTOR', quantity: 2, unit: 'NOS' },
    { description: 'FAN BELT' },
  ],
  spent: 90,
  limit: 10_000,
}

function open(path: string, state = devState()) {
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
const card = () => screen.findByRole('region', { name: 'Is this right?' })
/** One picture opens its own request as soon as it is dropped. */
async function added(saved: ReturnType<typeof open>): Promise<void> {
  await screen.findByRole('searchbox')
  drop('one')
  await waitFor(async () => {
    const page = (await saved())[0]?.pages[0]
    expect(page?.details?.state).toMatch(/offered|unread|none/)
    expect(page?.text).toBeTruthy()
  })
}

beforeEach(() => {
  read.mockReset().mockResolvedValue(SAID)
  standing.mockReset().mockResolvedValue({ on: true, owner: true, spent: 90, limit: 10_000 })
  device.read.mockReset().mockResolvedValue({ text: 'From: Somebody Else Ltd\nBearing 6205  12 pcs', partial: false })
  device.warm.mockReset()
  connectReader(null)
  connectReader({ read, standing, turn })
})
afterEach(() => {
  cleanup()
  setReadsOnline(true)
  businessReads(true)
  connectReader(null)
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('Guard: nothing read off a picture is saved until somebody says so', () => {
  it('waits beside the record, and one tap puts it there', async () => {
    const saved = open('/requests')
    await added(saved)
    const [before] = await saved()
    // The other reader's words were good enough for the old guessing to fill all of this in.
    expect(before).toMatchObject({ lineItems: [] })
    expect(before?.buyerName).toBeUndefined()
    expect(before?.pages[0]?.text).toContain('Bearing 6205')

    const offer = within(await card())
    expect(offer.getByText('Kano Flour Mills')).toBeInTheDocument()
    expect(offer.getByText('32A66-10101')).toBeInTheDocument()
    expect(offer.getByText('2 NOS')).toBeInTheDocument()
    expect(offer.getByText('How many is not clear')).toBeInTheDocument()
    expect(offer.getByText('Not found on it: Deliver to.')).toBeInTheDocument()

    fireEvent.click(offer.getByRole('button', { name: 'Yes, use this' }))
    await waitFor(async () => expect((await saved())[0]?.buyerName).toBe('Kano Flour Mills'))
    const [after] = await saved()
    expect(after).toMatchObject({ buyerReference: 'RFQ 80600', deadlineAt: '2026-12-24' })
    expect(after?.deliveryLocation).toBeUndefined()
    expect(after?.lineItems).toEqual([
      { itemNumber: '32A66-10101', description: 'STARTER MOTOR', quantityMilli: 2_000, unit: 'NOS' },
      { description: 'FAN BELT', quantityMilli: 0 },
    ])
    expect(screen.queryByRole('region', { name: 'Is this right?' })).toBeNull()
  })

  it('leaves the record alone when it is turned down', async () => {
    const saved = open('/requests')
    await added(saved)
    fireEvent.click(within(await card()).getByRole('button', { name: 'No, leave it out' }))
    await waitFor(async () => expect((await saved())[0]?.pages[0]?.details?.state).toBe('settled'))
    expect((await saved())[0]).toMatchObject({ lineItems: [] })
    expect((await saved())[0]?.buyerName).toBeUndefined()
  })

  it('takes it along when the quotation is asked for, and says so on the button', async () => {
    const saved = open('/requests')
    await added(saved)
    await card()
    expect(screen.queryByRole('button', { name: /^Create/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Use this and quote' }))
    await waitFor(async () => expect((await saved())[0]?.quotationId).toBeDefined())
    expect((await saved())[0]?.lineItems).toHaveLength(2)
  })

  it('finds it by a word only the picture had', async () => {
    const saved = open('/requests')
    await added(saved)
    fireEvent.click(await screen.findByRole('button', { name: 'Done' }))
    fireEvent.change(await screen.findByRole('searchbox'), { target: { value: '32a66 10101' } })
    expect(await screen.findAllByText('Check the details')).not.toHaveLength(0)
  })
})

describe('Guard: where it cannot be read, that is said, and the rest goes on', () => {
  it.each([
    ['spent', /Today’s free reading is used up/, true],
    ['unreachable', /the reader did not answer/, true],
    ['off', /The owner has switched off/, false],
  ])('%s', async (reason, words, again) => {
    read.mockRejectedValue(new NotReadOnline(reason))
    const saved = open('/requests')
    await added(saved)
    expect((await saved())[0]?.pages[0]?.text).toContain('Bearing 6205')
    expect((await saved())[0]?.lineItems, 'guessed from the searchable words').toEqual([])
    expect(await screen.findByText(words)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Read the details now' }) !== null).toBe(again)
  })

  it('asks again when told to, even after being refused', async () => {
    read.mockRejectedValueOnce(new NotReadOnline('spent'))
    const saved = open('/requests')
    await added(saved)
    expect(notNow()).toBe('spent')
    fireEvent.click(await screen.findByRole('button', { name: 'Read the details now' }))
    expect(within(await card()).getByText('Kano Flour Mills')).toBeInTheDocument()
  })

  it('says it is for those signed in, without an account', async () => {
    connectReader(null)
    const saved = open('/requests')
    await added(saved)
    expect(await screen.findByText(/only read for you when you are signed in/)).toBeInTheDocument()
    expect(read).not.toHaveBeenCalled()
  })

  it('takes up again what was being read when the app was closed', async () => {
    const state = devState()
    const repositories = createMemoryRepositories(state)
    const asset = await repositories.assets.store({ companyId: DEV_COMPANY_ID, kind: 'request_page', dataUrl: PIXEL, createdAt: '2026-12-27T10:00:00Z' }, { idempotencyKey: 'a' })
    await repositories.requests.create(
      { companyId: DEV_COMPANY_ID, receivedAt: '2026-12-27', changedAt: '2026-12-27T10:00:00Z', lineItems: [], pages: [{ id: 'pg_1', assetId: asset.id, text: 'read before', addedAt: '2026-12-27T10:00:00Z', details: { state: 'waiting' } }] },
      { idempotencyKey: 'b' },
    )
    render(<App repositories={repositories} companyId={DEV_COMPANY_ID} router="memory" initialPath="/requests" />)
    await waitFor(async () => expect((await repositories.requests.list(DEV_COMPANY_ID))[0]?.pages[0]?.details?.state).toBe('offered'))
    expect(device.read).not.toHaveBeenCalled()
  })
})

describe('Settings', () => {
  it('has a switch that really stops the sending', async () => {
    open('/settings/data')
    fireEvent.click(await screen.findByRole('switch', { name: 'Read details off pictures' }))
    expect(notNow()).toBe('switched_off')
  })
  it('lets the owner answer for everybody, and leaves the rest nothing to switch', async () => {
    turn.mockResolvedValue({ on: false, owner: true, spent: 90, limit: 10_000 })
    open('/settings/data')
    fireEvent.click(await screen.findByRole('switch', { name: 'For everyone in the business' }))
    await waitFor(() => expect(turn).toHaveBeenCalledWith(false))
    await waitFor(() => expect(notNow()).toBe('off'))
    cleanup()
    standing.mockResolvedValue({ on: false, owner: false, spent: 90, limit: 10_000 })
    open('/settings/data')
    expect(await screen.findByText(/switched off reading details off pictures for the whole business/)).toBeInTheDocument()
    expect(screen.queryByRole('switch', { name: 'Read details off pictures' })).toBeNull()
  })
  it('has none of it without an account', async () => {
    connectReader(null)
    open('/settings/data')
    await screen.findByText('Storage on this device')
    expect(screen.queryByRole('switch', { name: 'Read details off pictures' })).toBeNull()
  })
})

describe('what is sent', () => {
  it('is asked once for one page, whoever asks', async () => {
    await seenOn(new Blob(['x']), 'page')
    await seenOn(new Blob(['x']), 'page')
    expect(read).toHaveBeenCalledTimes(1)
  })
  it('is nothing at all with the switch off', async () => {
    setReadsOnline(false)
    await expect(seenOn(new Blob(['x']))).rejects.toMatchObject({ reason: 'switched_off' })
    expect(read).not.toHaveBeenCalled()
  })
  it('is small, and never a ribbon', () => {
    expect(sendingSize({ width: 4000, height: 3000 })).toEqual({ width: 1414, height: 1061 })
    expect(sendingSize({ width: 1080, height: 9000 }).width).toBe(900)
    expect(sendingSize({ width: 300, height: 200 })).toEqual({ width: 300, height: 200 })
  })
})

describe('what is made of it', () => {
  it('never settles a date that could be two', () => {
    expect(detailsFrom({ deadline: '03/04/2027', lines: [] })).toEqual({ state: 'offered', found: { deadlineSaid: '03/04/2027', lineItems: [] } })
  })
  it('knows a picture that asks for nothing', () => {
    expect(detailsFrom({ lines: [] })).toEqual({ state: 'none' })
  })
  it('tells the assistant when no quantity was given', () => {
    expect(inWords(SAID)).toBe('Buyer: Kano Flour Mills\nReference: RFQ 80600\nDeadline, as written: 24 December 2026\n1. 32A66-10101 | STARTER MOTOR | 2 NOS\n2. | FAN BELT | quantity not given')
  })
})
