/**
 * THE GUARDS the enquiry inbox was asked for (22 Dec 2026, revised).
 *
 * The feature is one gesture — drop the picture in, the app does the rest —
 * so the guards are mostly one shape: ONE interaction, then assert that a
 * complete record exists and that nothing was asked on the way.
 *
 * Each drives the real screens against the real repositories, because a
 * fixture proves a shape can be filled and nothing more. What they cannot
 * prove is the two things only a phone can: ML Kit reading a photograph, and
 * the Android share sheet handing one over. Those stay in PLAN.md as device
 * walks. Everything here runs with no network of any kind, which is the
 * offline guard's honest half — airplane mode on real hardware is §Q's gate.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { App } from '../../app/App'
import { DEV_COMPANY_ID, devState } from '../../app/seed'
import { createMemoryRepositories, type MemoryState } from '../../data/repositories'
import type { MutationContext } from '../../data/repositories'
import type { RequestRecord } from '../../domain/requests/types'
import { fingerprintOf } from '../../domain/requests/fingerprint'
import { queueFiles } from '../../web/share-target'
import { blobOf } from '../photos/resize'
import { connectReader } from '../capture/online'
import { readRfq } from './rfq'

/*
 * THE PHONE'S TWO HALVES, STOOD IN FOR.
 *
 * `shrinkPage` decodes through a canvas, which jsdom has not got, and ML Kit
 * needs a phone. Both are mocked to return fixed answers, and everything
 * between them — extraction, numbering, dedupe, labelling, indexing — is the
 * real code. The two mocked edges are precisely the two device walks.
 */
const PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
const OTHER_PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADElEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

const RFQ = [
  'From: Procurement, Okoro & Sons',
  'Request for quotation',
  'Tender no. T-4471',
  'Submission deadline: 24 December 2026',
  'Delivery location: Plot 14, Trans-Amadi, Port Harcourt',
  '1. 32A66-10101  Hydraulic hose assembly     12 pcs',
  '2. P012717      Filter element, fuel        6 pcs',
].join('\n')

const shrink = vi.hoisted(() => vi.fn(async () => PIXEL))
const THUMB = 'data:image/jpeg;base64,dGh1bWI='
const thumb = vi.hoisted(() => vi.fn(async () => 'data:image/jpeg;base64,dGh1bWI='))
const readImage = vi.hoisted(() => vi.fn(async () => ({ text: '', partial: false })))

vi.mock('../photos/resize', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../photos/resize')>()),
  // jsdom has no canvas, so what was shared passes through as it came.
  pageCopy: async (file: File) => ({
    smaller: false,
    thumb: await thumb(),
    dataUrl: await (file.name === 'shared.png'
      ? new Promise((done) => {
          const reader = new FileReader()
          reader.onload = () => done(reader.result)
          reader.readAsDataURL(file)
        })
      : shrink()),
  }),
}))

vi.mock('../../web/draw', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../web/draw')>()),
  openPicture: async () => ({ size: { width: 4000, height: 3000 }, make: async () => [PIXEL], close: () => undefined }),
}))
vi.mock('../capture/ports', () => ({
  capturePorts: () => ({
    speech: {
      availability: () => Promise.resolve({ ok: false, why: 'not_native' }),
      listen: () => Promise.reject(new Error('not_native')),
      stop: () => Promise.resolve(),
    },
    text: {
      availability: () => Promise.resolve({ ok: true }),
      read: () => Promise.reject(new Error('not_native')),
      readImage,
    },
  }),
}))

/** The one online, which names what the same picture asks for. What it says is only offered. */
async function namesDetails() {
  const { text } = await readImage()
  const { buyerName, buyerReference, deadlineAt, deliveryLocation, lineItems } = readRfq(text)
  return {
    ...(buyerName === undefined ? {} : { buyer: buyerName }),
    ...(buyerReference === undefined ? {} : { reference: buyerReference }),
    ...(deadlineAt === undefined ? {} : { deadline: deadlineAt }),
    ...(deliveryLocation === undefined ? {} : { deliveryLocation }),
    lines: lineItems.map(({ quantityMilli, ...line }) => ({ ...line, quantity: quantityMilli / 1000 })),
    spent: 0,
    limit: 10_000,
  }
}
/** The one tap that puts it on the record. */
const agree = async (): Promise<void> => {
  fireEvent.click(await screen.findByRole('button', { name: 'Yes, use this' }))
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Yes, use this' })).toBeNull())
}

beforeEach(() => {
  connectReader(null)
  connectReader({ read: namesDetails, standing: () => Promise.reject(new Error('not asked')), turn: () => Promise.reject(new Error('not asked')) })
})

/** What the phone's share sheet does. */
const queueShared = (dataUrl: string): void =>
  queueFiles([new File([blobOf(dataUrl)], 'shared.png', { type: 'image/png' })])

/** What a picture is known by: the file's own bytes, before anything is done to it. */
const printOf = async (file: Blob): Promise<string> =>
  (await fingerprintOf(new Uint8Array(await file.arrayBuffer()))) ?? ''
/** The file `dropIn` picks. */
const DROPPED = new Blob(['x'])

/** Every mutation carries an idempotency key — the repositories require one. */
const ctx = (what: string): MutationContext => ({ idempotencyKey: `test.${what}` })

function seeded(over: (state: MemoryState) => void = () => undefined) {
  const state = devState()
  const company = state.companies[0]
  if (company !== undefined) state.companies[0] = { ...company, name: 'Sola Ventures' }
  over(state)
  return { state, repositories: createMemoryRepositories(state) }
}

function renderAt(path: string, over?: (state: MemoryState) => void) {
  const { state, repositories } = seeded(over)
  render(
    <App
      repositories={repositories}
      companyId={DEV_COMPANY_ID}
      router="memory"
      initialPath={path}
    />,
  )
  return { state, repositories }
}

/** A page of a stored enquiry, with whatever fingerprint the test needs. */
const page = (fingerprint: string): RequestRecord['pages'][number] => ({
  id: 'pg_1',
  assetId: 'as_page_1',
  fingerprint,
  text: 'Tender T-4471 — 32A66-10101 Hydraulic hose assembly 12 pcs',
  addedAt: '2026-12-20T09:00:00.000Z',
})

/** One stored enquiry, as the store would hold it after a drop-in. */
const stored = (over: Partial<RequestRecord> = {}): RequestRecord => ({
  id: 'req_seed',
  companyId: DEV_COMPANY_ID,
  number: 'REQ-0001',
  receivedAt: '2026-12-20',
  changedAt: '2026-12-20T09:00:00.000Z',
  buyerName: 'Okoro & Sons',
  buyerReference: 'T-4471',
  lineItems: [{ description: 'Hydraulic hose assembly', quantityMilli: 12_000 }],
  pages: [page('abc123')],
  ...over,
})

const quotation = (id: string, status: 'issued' | 'void'): MemoryState['documents'][number] => ({
  id,
  companyId: DEV_COMPANY_ID,
  type: 'quotation',
  status,
  currency: 'NGN',
  lineItems: [],
  issueDate: '2026-12-21',
  issuedReference: 'QUO-0001-W1',
  frozenLabels: null,
  totalMinor: 0,
})

const withRequest = (request: RequestRecord) => (state: MemoryState) => {
  state.requests.push(request)
  state.assets.push({
    id: request.pages[0]?.assetId ?? 'as_page_1',
    companyId: DEV_COMPANY_ID,
    kind: 'request_page',
    dataUrl: PIXEL,
    createdAt: '2026-12-20T09:00:00.000Z',
  })
}

/**
 * THE WHOLE INTERACTION: open the chooser, pick a picture. That is all a
 * person does, and all any of these tests do.
 */
async function dropIn(
  user: ReturnType<typeof userEvent.setup>,
  { from = /New request/ }: { from?: RegExp } = {},
) {
  await user.click(await screen.findByRole('button', { name: from }))
  const input = screen
    .getByRole('dialog', { name: 'New request' })
    .querySelector<HTMLInputElement>('input[type="file"]')
  await user.upload(input as HTMLInputElement, new File(['x'], 'rfq.png', { type: 'image/png' }))
}

/** The other door: a page of an enquiry already open. */
async function addAnotherPage(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: 'Add another page' }))
  const input = screen
    .getByRole('dialog', { name: 'Add another page' })
    .querySelector<HTMLInputElement>('input[type="file"]')
  await user.upload(input as HTMLInputElement, new File(['x'], 'p2.png', { type: 'image/png' }))
}

describe('Guard — one picture makes a complete record, with one tap to agree to it', () => {
  it('numbers it, dates it, labels it, reads it and shows it', async () => {
    const user = userEvent.setup()
    shrink.mockResolvedValue(PIXEL)
    readImage.mockResolvedValue({ text: RFQ, partial: false })
    const { repositories } = renderAt('/requests')

    await dropIn(user)

    // The finished request, not a form and not a preview.
    expect(await screen.findByRole('heading', { name: 'REQ-0001' })).toBeInTheDocument()
    await agree()
    const rows = await repositories.requests.list(DEV_COMPANY_ID)
    expect(rows).toHaveLength(1)
    const saved = rows[0]
    expect(saved?.number).toBe('REQ-0001')
    expect(saved?.buyerName).toContain('Okoro & Sons')
    expect(saved?.buyerReference).toBe('T-4471')
    expect(saved?.deadlineAt).toBe('2026-12-24')
    expect(saved?.deliveryLocation).toContain('Trans-Amadi')
    expect(saved?.lineItems).toHaveLength(2)
    expect(saved?.pages).toHaveLength(1)
    expect(saved?.pages[0]?.text).toContain('32A66-10101')
    expect(saved?.receivedAt).not.toBe('')
    // Not quoted yet, by default and without being set.
    expect(saved?.quotationId).toBeUndefined()
    expect(screen.getByText('Not quoted yet')).toBeInTheDocument()
  })

  it('shows no form at any point — no field, no save, no confirm', async () => {
    const user = userEvent.setup()
    readImage.mockResolvedValue({ text: RFQ, partial: false })
    renderAt('/requests')

    await user.click(await screen.findByRole('button', { name: /New request/ }))
    const chooser = screen.getByRole('dialog', { name: 'New request' })
    // The chooser is three ways to pick a picture and nothing else.
    expect(chooser.querySelector('textarea')).toBeNull()
    expect(
      [...chooser.querySelectorAll('input')].filter((input) => input.type !== 'file'),
    ).toHaveLength(0)
    expect(screen.queryByRole('button', { name: /^Save/ })).toBeNull()

    const input = chooser.querySelector<HTMLInputElement>('input[type="file"]')
    await user.upload(input as HTMLInputElement, new File(['x'], 'rfq.png', { type: 'image/png' }))

    // And after: straight to the record. Nothing to confirm on the way.
    await screen.findByRole('heading', { name: 'REQ-0001' })
    expect(screen.queryByRole('button', { name: /^Save/ })).toBeNull()
    expect(document.querySelectorAll('textarea')).toHaveLength(0)
  })

  it('keeps the picture and the record even when nothing can be read off it', async () => {
    const user = userEvent.setup()
    // A photograph of a lorry, a blurred screenshot, an engine that gave up.
    readImage.mockRejectedValue(new Error('nothing_captured'))
    const { repositories } = renderAt('/requests')

    await dropIn(user)

    await screen.findByRole('heading', { name: 'REQ-0001' })
    const saved = (await repositories.requests.list(DEV_COMPANY_ID))[0]
    // Blanks are fine. A blank never blocks anything and is never a question.
    expect(saved?.pages).toHaveLength(1)
    expect(saved?.buyerReference).toBeUndefined()
    expect(saved?.lineItems).toEqual([])
  })
})

/** What a detail SAYS on the screen — the thing a person would read. */
const says = (label: string): string | null => screen.getByLabelText(label).textContent

/** Correcting one, the way a person does: tap it, type, look away. */
const correct = async (
  user: ReturnType<typeof userEvent.setup>,
  label: string,
  text: string,
): Promise<void> => {
  await user.click(screen.getByLabelText(label))
  const box = await screen.findByRole('textbox')
  await user.clear(box)
  await user.type(box, text)
  await user.tab()
}

describe('Guard — the one question, and only when nobody is named', () => {
  it('asks who it is from, answerable in one tap', async () => {
    const user = userEvent.setup()
    readImage.mockResolvedValue({
      text: 'Tender no. T-99\nBenin Fabrication Works\n1. ABC-1234 Widget 4 pcs',
      partial: false,
    })
    const { repositories } = renderAt('/requests')

    await dropIn(user)
    await screen.findByRole('heading', { name: 'REQ-0001' })

    await agree()
    // One question, with answers lifted off the picture and from the contacts
    // already stored. No field anywhere in it.
    const prompt = await screen.findByRole('dialog', { name: 'Who is this from?' })
    expect(prompt.querySelector('input')).toBeNull()
    await user.click(within(prompt).getByRole('button', { name: 'Benin Fabrication Works' }))

    await waitFor(async () => {
      const saved = (await repositories.requests.list(DEV_COMPANY_ID))[0]
      expect(saved?.buyerName).toBe('Benin Fabrication Works')
    })
    expect(screen.queryByRole('dialog', { name: 'Who is this from?' })).toBeNull()
    // And the SCREEN says so too. The walk found this apart: the record took
    // the name and the field went on showing nothing, because it had copied
    // its value once at mount.
    await waitFor(() => expect(says('Who asked')).toBe('Benin Fabrication Works'))
  })

  it('stays silent when it has nothing to offer, rather than asking a dead question', async () => {
    const user = userEvent.setup()
    // No name on the picture AND no contacts stored: a question here would
    // have no tappable answer, which is a form by another name. So the field
    // simply stays blank — and the request screen is where it gets corrected.
    readImage.mockResolvedValue({ text: 'Tender no. T-99\n1. ABC-1234 Widget 4 pcs', partial: false })
    renderAt('/requests')

    await dropIn(user)
    await screen.findByRole('heading', { name: 'REQ-0001' })
    expect(screen.queryByRole('dialog', { name: 'Who is this from?' })).toBeNull()
    // Blank, and saying so in words rather than as an empty box.
    expect(says('Who asked')).toBe('Nobody named yet')
  })

  it('does not ask when the picture names somebody', async () => {
    const user = userEvent.setup()
    readImage.mockResolvedValue({ text: RFQ, partial: false })
    renderAt('/requests')

    await dropIn(user)
    await screen.findByRole('heading', { name: 'REQ-0001' })
    expect(screen.queryByRole('dialog', { name: 'Who is this from?' })).toBeNull()
  })

  it('lets the question be left blank, and blocks nothing', async () => {
    const user = userEvent.setup()
    readImage.mockResolvedValue({
      text: 'Tender no. T-99\nBenin Fabrication Works\n1. ABC-1234 Widget 4 pcs',
      partial: false,
    })
    const { repositories } = renderAt('/requests')

    await dropIn(user)
    await screen.findByRole('heading', { name: 'REQ-0001' })
    await agree()
    const prompt = await screen.findByRole('dialog', { name: 'Who is this from?' })
    await user.click(within(prompt).getByRole('button', { name: /Leave it blank/ }))

    expect(screen.queryByRole('dialog', { name: 'Who is this from?' })).toBeNull()
    const saved = (await repositories.requests.list(DEV_COMPANY_ID))[0]
    // Blank, written down as an ANSWER, so the next visit does not ask again.
    expect(saved?.buyerName).toBe('')
    // Still a complete, numbered, quotable record.
    expect(saved?.number).toBe('REQ-0001')
    expect(screen.getByRole('button', { name: /Create quotation/ })).toBeEnabled()
  })
})

describe('Guard — numbers never repeat or skip', () => {
  it('gives the next number even after one is deleted', async () => {
    const user = userEvent.setup()
    readImage.mockResolvedValue({ text: RFQ, partial: false })
    const { repositories } = renderAt('/requests')
    await dropIn(user)
    await screen.findByRole('heading', { name: 'REQ-0001' })

    const first = (await repositories.requests.list(DEV_COMPANY_ID))[0]
    await repositories.requests.remove(first?.id ?? '', ctx('remove'))

    const second = await repositories.requests.create(
      {
        companyId: DEV_COMPANY_ID,
        receivedAt: '2026-12-22',
        changedAt: '2026-12-22T00:00:00.000Z',
        lineItems: [],
        pages: [],
      },
      ctx('create'),
    )
    // Not REQ-0001 again: a number is spent once it has existed.
    expect(second.number).toBe('REQ-0002')
  })
})

describe('Guard — the same screenshot cannot be added twice', () => {
  it('refuses it, names the request that has it, and writes nothing', async () => {
    const user = userEvent.setup()
    shrink.mockResolvedValue(PIXEL)
    readImage.mockResolvedValue({ text: RFQ, partial: false })
    const fingerprint = await printOf(DROPPED)
    const { repositories } = renderAt(
      '/requests',
      withRequest(stored({ pages: [page(fingerprint)] })),
    )

    await dropIn(user)

    expect(await screen.findByText(/already on REQ-0001/)).toBeInTheDocument()
    expect(await repositories.requests.list(DEV_COMPANY_ID)).toHaveLength(1)
  })

  it('accepts a different screenshot of the same enquiry', async () => {
    const user = userEvent.setup()
    const fingerprint = await fingerprintOf(PIXEL)
    shrink.mockResolvedValue(OTHER_PIXEL)
    readImage.mockResolvedValue({ text: 'Page two of the enquiry\n3. ZZ-9 Gasket 2 pcs', partial: false })
    const { repositories } = renderAt(
      '/requests',
      withRequest(stored({ pages: [page(fingerprint ?? '')] })),
    )

    await dropIn(user)

    await waitFor(async () => {
      expect(await repositories.requests.list(DEV_COMPANY_ID)).toHaveLength(2)
    })
  })
})

describe('Guard — a repeated buyer reference asks instead of duplicating', () => {
  it('offers both answers, and keeps the picture safe while it waits for one', async () => {
    const user = userEvent.setup()
    readImage.mockResolvedValue({ text: RFQ, partial: false })
    const { repositories } = renderAt('/requests', withRequest(stored()))

    await dropIn(user)

    await agree()
    expect(await screen.findByText(/REQ-0001 already has reference T-4471/)).toBeInTheDocument()
    // Its own record from the start: an app closed on the question loses nothing.
    expect(await repositories.requests.list(DEV_COMPANY_ID)).toHaveLength(2)

    await user.click(screen.getByRole('button', { name: 'Keep as separate' }))
    await waitFor(() => expect(screen.queryByText(/already has reference/)).toBeNull())
    const rows = await repositories.requests.list(DEV_COMPANY_ID)
    expect(rows.map((row) => row.number).sort()).toEqual(['REQ-0001', 'REQ-0002'])
  })

  it('folds the pages into the named request when that is the answer', async () => {
    const user = userEvent.setup()
    shrink.mockResolvedValue(OTHER_PIXEL)
    readImage.mockResolvedValue({ text: RFQ, partial: false })
    const { repositories } = renderAt('/requests', withRequest(stored()))

    await dropIn(user)
    await agree()
    await screen.findByText(/REQ-0001 already has reference T-4471/)
    await user.click(screen.getByRole('button', { name: /Add to REQ-0001/ }))

    await waitFor(async () => {
      const rows = await repositories.requests.list(DEV_COMPANY_ID)
      expect(rows).toHaveLength(1)
      expect(rows[0]?.pages).toHaveLength(2)
      expect(rows[0]?.lineItems.length).toBeGreaterThan(1)
      // The picture went with it: deleting the empty one must not take it.
      const kept = (await repositories.assets.list(DEV_COMPANY_ID)).map((asset) => asset.id)
      for (const page of rows[0]?.pages ?? []) expect(kept).toContain(page.assetId)
    })
    expect(await screen.findByRole('heading', { name: 'REQ-0001' })).toBeInTheDocument()
  })
})

describe('Guard — the same enquiry is in here once (owner, 30 Dec 2026)', () => {
  const both = [
    { itemNumber: '32A66-10101', description: 'Hydraulic hose assembly', quantityMilli: 12_000 },
    { itemNumber: 'P012717', description: 'Filter element, fuel', quantityMilli: 6_000 },
  ]
  it('puts another picture of it with the one that is there, by itself, and says so', async () => {
    const user = userEvent.setup()
    shrink.mockResolvedValue(OTHER_PIXEL)
    readImage.mockResolvedValue({ text: RFQ, partial: false })
    const { repositories } = renderAt('/requests', withRequest(stored({ lineItems: both })))
    await dropIn(user)
    expect(await screen.findByText(/^This is REQ-0001 again/)).toBeInTheDocument()
    await waitFor(async () => {
      const rows = await repositories.requests.list(DEV_COMPANY_ID)
      expect(rows).toHaveLength(1)
      // The picture is not lost, and nothing is asked for twice.
      expect(rows[0]?.pages).toHaveLength(2)
      expect(rows[0]?.lineItems).toHaveLength(2)
    })
  })

  it('asks about two that were in here before, and not again once told they are two', async () => {
    window.localStorage.clear()
    const twice = (state: MemoryState) => {
      withRequest(stored({ lineItems: both }))(state)
      state.requests.push(stored({ id: 'req_two', number: 'REQ-0002', lineItems: both, pages: [{ ...page('def456'), id: 'other' }] }))
    }
    renderAt('/requests/req_two', twice)
    fireEvent.click(await screen.findByRole('button', { name: 'Keep as separate' }))
    cleanup()
    renderAt('/requests', twice)
    await screen.findAllByText(/REQ-0002/)
    expect(screen.queryByText(/already has reference/)).toBeNull()
  })
})

describe('Guard — several pages hang on one request', () => {
  it('adds another page in one tap, with the same processing', async () => {
    const user = userEvent.setup()
    shrink.mockResolvedValue(OTHER_PIXEL)
    readImage.mockResolvedValue({ text: 'Page two\n3. ZZ-9 Gasket 2 pcs', partial: false })
    const { repositories } = renderAt('/requests/req_seed', withRequest(stored()))

    await addAnotherPage(user)
    await agree()

    await waitFor(async () => {
      const saved = await repositories.requests.get(DEV_COMPANY_ID, 'req_seed')
      expect(saved?.pages).toHaveLength(2)
      // The second page's lines were read too, not just stored as a picture.
      expect(saved?.lineItems.length).toBeGreaterThan(1)
    })
    const pages = (await repositories.assets.list(DEV_COMPANY_ID)).filter(
      (asset) => asset.kind === 'request_page',
    )
    expect(pages).toHaveLength(2)
  })
})

describe('Guard — the badge matches the untreated count', () => {
  it('counts what is waiting on Home', async () => {
    renderAt('/', (state) => {
      withRequest(stored())(state)
      state.requests.push(stored({ id: 'req_two', number: 'REQ-0002', pages: [] }))
    })
    const card = await screen.findByLabelText('2 requests')
    expect(within(card).getByText('2')).toBeInTheDocument()
  })

  it('shows no badge once every enquiry has been answered', async () => {
    renderAt('/', (state) => {
      state.documents.push({
        id: 'doc_answer',
        companyId: DEV_COMPANY_ID,
        type: 'quotation',
        status: 'draft',
        currency: 'NGN',
        lineItems: [],
        issueDate: '2026-12-21',
        issuedReference: null,
        frozenLabels: null,
        totalMinor: 0,
      })
      withRequest(stored({ quotationId: 'doc_answer' }))(state)
    })
    const card = await screen.findByLabelText('Requests')
    expect(within(card).queryByText('0')).toBeNull()
  })
})

describe('Guard — search finds a part number that only a page says', () => {
  it('matches the OCR text from the inbox', async () => {
    const user = userEvent.setup()
    renderAt('/requests', withRequest(stored()))
    await screen.findByText('REQ-0001')

    await user.type(screen.getByRole('searchbox'), '32A66-10101')
    await waitFor(() => expect(screen.getByText('REQ-0001')).toBeInTheDocument())

    await user.clear(screen.getByRole('searchbox'))
    await user.type(screen.getByRole('searchbox'), 'crankshaft')
    await waitFor(() => expect(screen.queryByText('REQ-0001')).toBeNull())
  })

  it('matches it from Home as well', async () => {
    const user = userEvent.setup()
    renderAt('/', withRequest(stored()))

    await user.type(await screen.findByRole('searchbox'), '32A66-10101')
    await user.click(await screen.findByRole('button', { name: /^REQ-0001/ }))
    expect(await screen.findByRole('heading', { name: 'REQ-0001' })).toBeInTheDocument()
  })
})

describe('Guard — the picker is a sheet under the thumb, not a panel in the air', () => {
  it('is drawn outside the screen, where the nav cannot land on it', async () => {
    // Structure, because paint order is not something these tests can see:
    // Shell's main is a stacking context, so a sheet written inside it sorts
    // among main's children and the nav pill — main's sibling at z-20 — lands
    // on the bottom row. The nav covered "Save request" on this very screen
    // once; CaptureSheet and the page viewer hit the same wall.
    const user = userEvent.setup()
    renderAt('/requests')
    await user.click(await screen.findByRole('button', { name: /New request/ }))

    const sheet = await screen.findByRole('dialog', { name: 'New request' })
    expect(sheet.closest('main'), 'the picker was drawn inside the screen').toBeNull()
    expect(sheet.parentElement).toBe(document.body)
  })

  it('offers three ways in, each one whole row wide', async () => {
    const user = userEvent.setup()
    renderAt('/requests')
    await user.click(await screen.findByRole('button', { name: /New request/ }))
    const sheet = await screen.findByRole('dialog', { name: 'New request' })

    // Three equal choices that look equal. They wrapped to different heights
    // side by side at 390px: "Add a screenshot" over two lines, "Paste" short
    // beside it, all three halfway up the screen.
    for (const label of ['Add a screenshot', 'Take a photo', 'Paste']) {
      expect(within(sheet).getByText(label).closest('label, button')).toHaveClass('w-full')
    }
  })

  it('closes on Escape and on the backdrop, not on the sheet itself', async () => {
    const user = userEvent.setup()
    renderAt('/requests')
    await user.click(await screen.findByRole('button', { name: /New request/ }))
    const sheet = await screen.findByRole('dialog', { name: 'New request' })

    // A tap that lands on the sheet is a choice, not a dismissal.
    await user.click(within(sheet).getByText('Pick a screenshot, a PDF or any file. Everything else is read off it.'))
    expect(screen.queryByRole('dialog', { name: 'New request' })).not.toBeNull()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'New request' })).toBeNull()
  })
})

describe('Guard — the details are read, not filled in', () => {
  it('shows every detail as words, with no box until one is tapped', async () => {
    const user = userEvent.setup()
    renderAt('/requests/req_seed', withRequest(stored({ deliveryLocation: 'Ifo, Ogun State' })))
    await screen.findByRole('heading', { name: 'REQ-0001' })

    // A record, not a form: what the picture said, in words. The screen it
    // replaced drew six filled boxes and looked like six slots to fill.
    expect(screen.queryAllByRole('textbox')).toHaveLength(0)
    expect(says('Deliver to')).toBe('Ifo, Ogun State')

    // And the correction is still one tap away, in place.
    await user.click(screen.getByLabelText('Deliver to'))
    const box = screen.getByRole('textbox')
    expect(box).toHaveValue('Ifo, Ogun State')
    expect(box).toHaveFocus()
  })

  it('puts the words back when the correction is finished', async () => {
    const user = userEvent.setup()
    renderAt('/requests/req_seed', withRequest(stored()))
    await screen.findByRole('heading', { name: 'REQ-0001' })

    await correct(user, 'Deliver to', 'Plot 14, Trans-Amadi')

    await waitFor(() => expect(says('Deliver to')).toBe('Plot 14, Trans-Amadi'))
    expect(screen.queryAllByRole('textbox')).toHaveLength(0)
  })

  it('leaves a detail alone when the correction is abandoned', async () => {
    const user = userEvent.setup()
    const { repositories } = renderAt(
      '/requests/req_seed',
      withRequest(stored({ deliveryLocation: 'Ifo, Ogun State' })),
    )
    await screen.findByRole('heading', { name: 'REQ-0001' })

    await user.click(screen.getByLabelText('Deliver to'))
    await user.type(screen.getByRole('textbox'), ' and somewhere else')
    await user.keyboard('{Escape}')

    expect(says('Deliver to')).toBe('Ifo, Ogun State')
    const saved = await repositories.requests.get(DEV_COMPANY_ID, 'req_seed')
    expect(saved?.deliveryLocation).toBe('Ifo, Ogun State')
  })
})

describe('Guard — all four dates are recorded', () => {
  it('shows when it came in, when it is due, when it changed and when it was answered', async () => {
    const user = userEvent.setup()
    renderAt('/requests', withRequest(stored({ deadlineAt: '2026-12-24' })))
    await user.click(await screen.findByRole('button', { name: /^REQ-0001/ }))

    await screen.findByRole('heading', { name: 'REQ-0001' })
    const dateOf = (question: string): string | undefined =>
      screen.getByText(question).parentElement?.querySelector('dd')?.textContent ?? undefined
    expect(dateOf('Came in')).toBe('20 Dec 2026')
    expect(dateOf('Last changed')).toBe('20 Dec 2026')
    expect(dateOf('Quoted')).toBe('—')
    expect(says('They need it by')).toBe('24 Dec 2026')
  })

  it('moves "last changed" when a detail is corrected', async () => {
    const user = userEvent.setup()
    const { repositories } = renderAt('/requests/req_seed', withRequest(stored()))
    await screen.findByRole('heading', { name: 'REQ-0001' })
    await correct(user, 'Deliver to', 'Plot 14, Trans-Amadi')

    await waitFor(async () => {
      const saved = await repositories.requests.get(DEV_COMPANY_ID, 'req_seed')
      expect(saved?.deliveryLocation).toBe('Plot 14, Trans-Amadi')
      expect(saved?.changedAt).not.toBe('2026-12-20T09:00:00.000Z')
    })
  })
})

describe('Guard — quoting, and what it carries', () => {
  it('stays untreated until a quotation exists, then carries the lines with no prices', async () => {
    const user = userEvent.setup()
    const { repositories } = renderAt('/requests/req_seed', withRequest(stored()))

    expect(await screen.findByText('Not quoted yet')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Create quotation/ }))

    await waitFor(async () => {
      const saved = await repositories.requests.get(DEV_COMPANY_ID, 'req_seed')
      expect(saved?.quotationId).toBeDefined()
    })
    const saved = await repositories.requests.get(DEV_COMPANY_ID, 'req_seed')
    const quotation = await repositories.documents.get(DEV_COMPANY_ID, saved?.quotationId ?? '')
    expect(quotation?.lineItems).toHaveLength(1)
    expect(quotation?.lineItems[0]?.description).toContain('Hydraulic hose assembly')
    expect(quotation?.lineItems[0]?.quantityMilli).toBe(12_000)
    // PRICES BLANK. What the goods are worth is the owner's answer.
    expect(quotation?.lineItems[0]?.unitPriceMinor).toBeUndefined()
  })

  it('reverts to untreated when that quotation is cancelled', async () => {
    renderAt('/requests/req_seed', (state) => {
      withRequest(stored({ quotationId: 'doc_void' }))(state)
      state.documents.push({
        id: 'doc_void',
        companyId: DEV_COMPANY_ID,
        type: 'quotation',
        status: 'void',
        currency: 'NGN',
        lineItems: [],
        issueDate: '2026-12-21',
        issuedReference: 'QUO-0001-W1',
        frozenLabels: null,
        totalMinor: 0,
      })
    })
    // No toggle put it back: the void quotation stopped being an answer.
    expect(await screen.findByText('Not quoted yet')).toBeInTheDocument()
  })
})

describe('Guard — deleting a request puts it in the Bin with its images, and they go with it for good', () => {
  it('asks first, and the Bin emptied removes the page assets, not only the row', async () => {
    const user = userEvent.setup()
    const { repositories } = renderAt('/requests/req_seed', withRequest(stored()))
    await user.click(await screen.findByRole('button', { name: 'Actions' }))
    await user.click(screen.getByRole('button', { name: /Delete this request/ }))
    expect(await repositories.requests.list(DEV_COMPANY_ID)).toHaveLength(1)
    await user.click(within(await screen.findByRole('dialog', { name: /^Delete/ })).getByRole('button', { name: /^Delete/ }))

    await waitFor(async () => {
      expect(await repositories.requests.list(DEV_COMPANY_ID)).toHaveLength(0)
    })
    expect(await repositories.bin.list(DEV_COMPANY_ID)).toHaveLength(1)
    await repositories.bin.empty(DEV_COMPANY_ID, { idempotencyKey: 'emptied' })
    const pages = (await repositories.assets.list(DEV_COMPANY_ID)).filter(
      (asset) => asset.kind === 'request_page',
    )
    expect(pages, 'the screenshots outlived the record they belonged to').toHaveLength(0)
  })
})

describe('Guard — it survives being thrown away and reopened', () => {
  it('comes back from the store with everything that was read off the page', async () => {
    const user = userEvent.setup()
    readImage.mockResolvedValue({ text: RFQ, partial: false })
    const { repositories } = renderAt('/requests')
    await dropIn(user)
    await screen.findByRole('heading', { name: 'REQ-0001' })
    await agree()

    cleanup()
    const rows = await repositories.requests.list(DEV_COMPANY_ID)
    expect(rows).toHaveLength(1)
    expect(rows[0]?.buyerReference).toBe('T-4471')
    expect(rows[0]?.lineItems).toHaveLength(2)
    expect(rows[0]?.pages[0]?.text).toContain('32A66-10101')
  })
})

describe('Guard — the picture itself is kept, not just a note that there was one', () => {
  it('stores the bytes that were dropped in, and shows them back', async () => {
    const user = userEvent.setup()
    readImage.mockResolvedValue({ text: RFQ, partial: false })
    // A picture distinguishable from every other in this file, so "it kept A
    // picture" cannot pass for "it kept THIS one".
    const dropped = `data:image/jpeg;base64,${'Zm9vYmFy'.repeat(4)}`
    shrink.mockResolvedValue(dropped)
    const { repositories } = renderAt('/requests')

    await dropIn(user)
    await screen.findByRole('heading', { name: 'REQ-0001' })

    // In the store, byte for byte. The count of assets was the old
    // assertion, and a mapper writing an empty string passed it.
    const saved = (await repositories.requests.list(DEV_COMPANY_ID))[0]
    const page = saved?.pages[0]
    expect(page).toBeDefined()
    const asset = await repositories.assets.get(page?.assetId ?? '')
    expect(asset?.kind).toBe('request_page')
    expect(asset?.dataUrl).toBe(dropped)

    // And on the screen, as the picture of page one — the thing a person
    // comes back a week later to read.
    const shown = screen.getByRole('button', { name: 'Page 1 of this enquiry' })
    expect(shown.querySelector('img')).toHaveAttribute('src', dropped)

    // Full size, in one tap, because a thumbnail is not a reference.
    await user.click(shown)
    const zoomed = await screen.findByRole('dialog')
    expect(within(zoomed).getByRole('img')).toHaveAttribute('src', dropped)

    // And a way back out that is not a guess. The walk found the picture
    // opening with no control inside it and no key that closed it.
    const close = within(zoomed).getByRole('button', { name: 'Close this page' })
    await waitFor(() => expect(close).toHaveFocus())
    await user.click(close)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(shown).toHaveFocus()
  })

  it('draws the full-size picture outside the screen that would bury it', async () => {
    // Structure, because no test here can see paint order: Shell's main is a
    // stacking context, so an overlay written inside it is sorted among
    // main's children whatever its z-index says, and the demo banner lands on
    // top of the only way out. A browser found that; this holds it.
    const user = userEvent.setup()
    renderAt('/requests/req_seed', withRequest(stored()))
    await user.click(await screen.findByRole('button', { name: 'Page 1 of this enquiry' }))

    const zoomed = await screen.findByRole('dialog')
    expect(zoomed.closest('main'), 'the picture was drawn inside the screen').toBeNull()
    expect(zoomed.parentElement).toBe(document.body)
  })

  it('closes the full-size picture with a key as well as a tap', async () => {
    const user = userEvent.setup()
    renderAt('/requests/req_seed', withRequest(stored()))
    await user.click(await screen.findByRole('button', { name: 'Page 1 of this enquiry' }))
    await screen.findByRole('dialog')

    await user.keyboard('{Escape}')

    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('still holds the picture after everything is thrown away and reopened', async () => {
    const user = userEvent.setup()
    readImage.mockResolvedValue({ text: RFQ, partial: false })
    const dropped = `data:image/jpeg;base64,${'a2VwdA=='.repeat(4)}`
    shrink.mockResolvedValue(dropped)
    const { repositories } = renderAt('/requests')

    await dropIn(user)
    await screen.findByRole('heading', { name: 'REQ-0001' })
    cleanup()

    const saved = (await repositories.requests.list(DEV_COMPANY_ID))[0]
    const asset = await repositories.assets.get(saved?.pages[0]?.assetId ?? '')
    expect(asset?.dataUrl, 'the screenshot did not outlive the screen').toBe(dropped)
    // The words read off it are kept beside it, so search still finds the
    // part number without the picture having to be read again.
    expect(saved?.pages[0]?.text).toContain('32A66-10101')
  })

  it('keeps a picture nothing could be read off', async () => {
    const user = userEvent.setup()
    // No recogniser at all — a browser, or a phone that refused. The record
    // is blank and the picture is still the whole point of it.
    readImage.mockRejectedValue(new Error('no engine here'))
    const dropped = `data:image/jpeg;base64,${'dW5yZWFk'.repeat(4)}`
    shrink.mockResolvedValue(dropped)
    const { repositories } = renderAt('/requests')

    await dropIn(user)
    await screen.findByRole('heading', { name: 'REQ-0001' })

    const saved = (await repositories.requests.list(DEV_COMPANY_ID))[0]
    const asset = await repositories.assets.get(saved?.pages[0]?.assetId ?? '')
    expect(asset?.dataUrl).toBe(dropped)
  })

  it('says so when a page has lost its picture, rather than hiding the page', async () => {
    // The record knows a page was added and the asset is not there: a row
    // that silently vanishes is how a lost screenshot goes unnoticed.
    renderAt('/requests/req_seed', (state) => {
      state.requests.push(stored())
    })

    expect(await screen.findByText(/This page is missing its picture\./)).toBeInTheDocument()
  })
})

describe('Guard — none of it touches the network', () => {
  it('drops a picture in with fetch torn out', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => {
      throw new Error('the enquiry inbox reached for the network')
    })
    try {
      const user = userEvent.setup()
      readImage.mockResolvedValue({ text: RFQ, partial: false })
      renderAt('/requests')
      await dropIn(user)
      await screen.findByRole('heading', { name: 'REQ-0001' })
      expect(fetchSpy).not.toHaveBeenCalled()
    } finally {
      fetchSpy.mockRestore()
    }
  })
})

describe('Guard — a screenshot shared in from another app', () => {
  it('becomes a request with no tap at all, and a finished one with the one to agree', async () => {
    readImage.mockResolvedValue({ text: RFQ, partial: false })
    const { repositories } = renderAt('/requests')
    await screen.findByText('No enquiries yet')

    // What the Android share sheet does: hands the bytes over. Nobody taps
    // anything in the app — this is the whole of the main path.
    queueShared(PIXEL)

    expect(await screen.findByRole('heading', { name: 'REQ-0001' })).toBeInTheDocument()
    await agree()
    await waitFor(async () => {
      const saved = (await repositories.requests.list(DEV_COMPANY_ID))[0]
      expect(saved?.buyerReference).toBe('T-4471')
      expect(saved?.pages).toHaveLength(1)
    })
  })

  it('takes one shared while the inbox is already open', async () => {
    readImage.mockResolvedValue({ text: RFQ, partial: false })
    const { repositories } = renderAt('/requests')
    await screen.findByText('No enquiries yet')

    queueShared(PIXEL)
    await screen.findByRole('heading', { name: 'REQ-0001' })
    // A route you are already on remounts nothing, so the second share is
    // taken because arrivals are announced, not merely parked.
    readImage.mockResolvedValue({ text: 'Tender no. T-9000\n1. ZZ-9 Gasket 2 pcs', partial: false })
    shrink.mockResolvedValue(OTHER_PIXEL)
    queueShared(OTHER_PIXEL)

    await waitFor(async () => {
      const rows = await repositories.requests.list(DEV_COMPANY_ID)
      expect(rows.map((row) => row.number)).toEqual(['REQ-0001', 'REQ-0002'])
    })
  })
})

describe('Guard — saving is the default, and Done is just leaving', () => {
  it('has saved everything before either option is offered, and Done writes nothing', async () => {
    const user = userEvent.setup()
    readImage.mockResolvedValue({ text: RFQ, partial: false })
    const { state, repositories } = renderAt('/requests')
    const documents = state.documents.length

    await dropIn(user)
    await screen.findByRole('heading', { name: 'REQ-0001' })
    // One button, which says that it takes what was read along with it.
    expect(await screen.findByRole('button', { name: 'Use this and quote' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Create quotation' })).toBeNull()
    await waitFor(async () => expect((await repositories.requests.list(DEV_COMPANY_ID))[0]?.pages[0]?.text).not.toBe(''))
    const before = await repositories.requests.list(DEV_COMPANY_ID)
    expect(before).toHaveLength(1)

    await user.click(screen.getByRole('button', { name: 'Done' }))

    // Back in the box, sitting there, exactly as it was saved.
    expect(await screen.findByRole('heading', { name: 'Requests' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^REQ-0001.*Not quoted yet/ })).toBeInTheDocument()
    expect(await repositories.requests.list(DEV_COMPANY_ID)).toEqual(before)
    expect(state.documents).toHaveLength(documents)
  })

  it('still offers Done, and nothing else to make, once it is answered', async () => {
    renderAt('/requests/req_seed', (state) => {
      withRequest(stored({ quotationId: 'doc_q' }))(state)
      state.documents.push(quotation('doc_q', 'issued'))
    })
    expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Create quotation' })).toBeNull()
  })
})

describe('Guard — the list is newest first, with one filter', () => {
  it('orders by when it came in and offers no other order', async () => {
    renderAt('/requests', (state) => {
      withRequest(stored({ id: 'r1', number: 'REQ-0001', receivedAt: '2026-12-18' }))(state)
      withRequest(stored({ id: 'r3', number: 'REQ-0003', receivedAt: '2026-12-20' }))(state)
      withRequest(
        stored({ id: 'r2', number: 'REQ-0002', receivedAt: '2026-12-19', deadlineAt: '2026-12-19' }),
      )(state)
    })
    const rows = await screen.findAllByRole('button', { name: /^REQ-000/ })
    expect(rows.map((row) => /REQ-\d+/.exec(row.textContent ?? '')?.[0])).toEqual([
      'REQ-0003',
      'REQ-0002',
      'REQ-0001',
    ])
    expect(screen.queryByRole('group', { name: 'Sort by' })).toBeNull()
    const filter = screen.getByRole('group', { name: 'Show' })
    expect(within(filter).getAllByRole('button').map((chip) => chip.textContent)).toEqual([
      'All',
      'Not quoted',
      'Quoted',
    ])
  })
})

describe('Guard — the quotation and the request name each other', () => {
  it('leads from the quotation back to the enquiry it answers', async () => {
    const user = userEvent.setup()
    renderAt('/doc/doc_q', (state) => {
      withRequest(stored({ quotationId: 'doc_q' }))(state)
      state.documents.push(quotation('doc_q', 'issued'))
    })
    await user.click(await screen.findByRole('button', { name: 'Request REQ-0001' }))
    expect(await screen.findByRole('heading', { name: 'REQ-0001' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Answered by QUO-0001-W1/ })).toBeInTheDocument()
  })

  it('makes a NEW quotation after the first one was cancelled', async () => {
    const user = userEvent.setup()
    const { repositories } = renderAt('/requests/req_seed', withRequest(stored()))
    await user.click(await screen.findByRole('button', { name: 'Create quotation' }))
    const answer = async () =>
      (await repositories.requests.get(DEV_COMPANY_ID, 'req_seed'))?.quotationId
    await waitFor(async () => expect(await answer()).toBeDefined())
    const first = (await answer()) ?? ''
    cleanup()

    await repositories.documents.issue(
      first,
      {
        reference: 'QUO-0009-W1',
        frozenLabels: {
          printedTitle: 'QUOTATION',
          partyLabel: 'Bill to',
          signatureCaption: 'Signed',
          language: 'en',
        },
        totalMinor: 0,
      },
      ctx('issue'),
    )
    const open = (path: string) =>
      render(
        <App
          repositories={repositories}
          companyId={DEV_COMPANY_ID}
          router="memory"
          initialPath={path}
        />,
      )

    // Cancelled the way a person cancels one, on the quotation's own screen.
    open(`/doc/${first}`)
    await user.click(await screen.findByRole('button', { name: 'More' }))
    await user.click(await screen.findByRole('button', { name: 'Cancel quotation' }))
    const asked = within(await screen.findByRole('dialog', { name: 'Cancel quotation' }))
    await user.type(asked.getByRole('textbox', { name: /^Why/ }), 'Priced wrongly')
    await user.type(asked.getByRole('textbox', { name: /^Type/ }), (await repositories.documents.get(DEV_COMPANY_ID, first))?.issuedReference ?? '')
    await user.click(asked.getByRole('button', { name: 'Cancel quotation' }))
    await waitFor(async () =>
      expect((await repositories.documents.get(DEV_COMPANY_ID, first))?.status).toBe('void'),
    )
    cleanup()

    open('/requests/req_seed')
    expect(await screen.findByText('Not quoted yet')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Create quotation' }))

    // Not the cancelled one handed back by its idempotency key.
    await waitFor(async () => expect(await answer()).not.toBe(first))
    const second = await repositories.documents.get(DEV_COMPANY_ID, (await answer()) ?? '')
    expect(second?.status).toBe('draft')
    expect(second?.lineItems).toHaveLength(1)
  })
})

describe('Guard — the customer crosses, matched or offered as new', () => {
  it('offers a buyer nobody has saved, and one tap adds them', async () => {
    const user = userEvent.setup()
    const { repositories } = renderAt(
      '/requests/req_seed',
      withRequest(stored({ buyerName: 'Benin Fabrication Works' })),
    )
    await user.click(await screen.findByRole('button', { name: 'Create quotation' }))

    // Offered, not made: the customer book is untouched until the tap (§N).
    const add = await screen.findByRole('button', { name: /Add .*Benin Fabrication Works/ })
    const names = async () =>
      (await repositories.customers.list(DEV_COMPANY_ID)).map((row) => row.name)
    expect(await names()).not.toContain('Benin Fabrication Works')
    await user.click(add)
    // The ordinary new-customer card, already holding the name.
    await user.click(await screen.findByRole('button', { name: /^(Save|Add)/ }))
    await waitFor(async () => expect(await names()).toContain('Benin Fabrication Works'))
  })

  it('carries one already in the book without asking', async () => {
    const user = userEvent.setup()
    const { repositories } = renderAt('/requests/req_seed', (state) => {
      withRequest(stored({ buyerName: 'Benin Fabrication Works' }))(state)
      state.customers.push({ id: 'cu_b', companyId: DEV_COMPANY_ID, name: 'Benin Fabrication Works', kind: 'company', labels: [] })
    })
    await user.click(await screen.findByRole('button', { name: 'Create quotation' }))
    await waitFor(async () => {
      const id = (await repositories.requests.get(DEV_COMPANY_ID, 'req_seed'))?.quotationId
      const made = await repositories.documents.get(DEV_COMPANY_ID, id ?? '')
      expect(made?.customerId).toBe('cu_b')
    })
  })

  it('lets go of the matched contact when the name is corrected', async () => {
    const user = userEvent.setup()
    const { repositories } = renderAt('/requests/req_seed', (state) => {
      withRequest(stored({ customerId: 'cu_b' }))(state)
      state.customers.push({ id: 'cu_b', companyId: DEV_COMPANY_ID, name: 'Benin Works', kind: 'company', labels: [] })
    })
    await waitFor(() => expect(says('Who asked')).toBe('Benin Works'))
    await correct(user, 'Who asked', 'Warri Marine')
    await waitFor(() => expect(says('Who asked')).toBe('Warri Marine'))
    const saved = await repositories.requests.get(DEV_COMPANY_ID, 'req_seed')
    expect(saved?.customerId).toBeUndefined()
  })
})

describe('Guard — every door is checked the same way', () => {
  it('refuses the same screenshot from "add another page" too', async () => {
    const user = userEvent.setup()
    shrink.mockResolvedValue(PIXEL)
    readImage.mockResolvedValue({ text: RFQ, partial: false })
    const print = await printOf(DROPPED)
    const { repositories } = renderAt(
      '/requests/req_seed',
      withRequest(stored({ pages: [page(print)] })),
    )
    await addAnotherPage(user)
    expect(await screen.findByText(/already on REQ-0001/)).toBeInTheDocument()
    expect((await repositories.requests.get(DEV_COMPANY_ID, 'req_seed'))?.pages).toHaveLength(1)
  })

  it('refuses one shared twice in the same breath, and one that starts the app', async () => {
    readImage.mockResolvedValue({ text: 'Benin Fabrication Works', partial: false })
    const print = await printOf(blobOf(PIXEL))
    // Queued BEFORE the app exists: a cold start, where the list is not
    // loaded yet when the picture lands.
    queueShared(PIXEL)
    queueShared(OTHER_PIXEL)
    queueShared(OTHER_PIXEL)
    const { repositories } = renderAt(
      '/requests',
      withRequest(stored({ pages: [page(print)] })),
    )
    await waitFor(async () => {
      expect((await repositories.requests.list(DEV_COMPANY_ID)).length).toBeGreaterThan(1)
    })
    expect(await screen.findByText(/already on REQ-0002/)).toBeInTheDocument()
    expect(
      (await repositories.requests.list(DEV_COMPANY_ID)).map((row) => row.number).sort(),
    ).toEqual(['REQ-0001', 'REQ-0002'])
  })

  it('fills only what is blank from a second page, and doubles no line', async () => {
    const user = userEvent.setup()
    shrink.mockResolvedValue(OTHER_PIXEL)
    readImage.mockResolvedValue({ text: RFQ, partial: false })
    const { repositories } = renderAt('/requests/req_seed', (state) => {
      const { buyerReference: _none, ...seed } = stored({
        buyerName: 'Corrected By Hand',
        lineItems: [
          { itemNumber: '32A66-10101', description: 'Hydraulic hose assembly', quantityMilli: 12_000 },
        ],
      })
      withRequest(seed)(state)
    })
    await addAnotherPage(user)
    await agree()
    await waitFor(async () => {
      const saved = await repositories.requests.get(DEV_COMPANY_ID, 'req_seed')
      expect(saved?.pages).toHaveLength(2)
      expect(saved?.buyerName).toBe('Corrected By Hand')
      expect(saved?.buyerReference).toBe('T-4471')
      expect(saved?.deliveryLocation).toContain('Trans-Amadi')
      expect(saved?.lineItems.map((line) => line.itemNumber)).toEqual(['32A66-10101', 'P012717'])
    })
  })
})

describe('Guard — the search covers ALL of a page', () => {
  it('finds a part number below a very long email', async () => {
    const user = userEvent.setup()
    const long = Array.from({ length: 900 }, (_, i) => `word${i}`).join(' ')
    renderAt(
      '/requests',
      withRequest(stored({ pages: [{ ...page('x'), text: `${long}\n77B21-90909 Gasket` }] })),
    )
    await user.type(await screen.findByRole('searchbox'), '77B21-90909')
    expect(screen.getByRole('button', { name: /^REQ-0001/ })).toBeInTheDocument()
  })
})

describe('Guard — a share that starts the app waits for the records', () => {
  it('is checked against what is saved, not against a list still empty', async () => {
    readImage.mockResolvedValue({ text: 'Benin Fabrication Works', partial: false })
    const print = await printOf(blobOf(PIXEL))
    const { repositories } = seeded(withRequest(stored({ pages: [page(print)] })))
    // A phone's first read takes a moment; the memory store's never does.
    const slow = {
      ...repositories,
      requests: {
        ...repositories.requests,
        list: async (companyId: string) => {
          await new Promise((resolve) => setTimeout(resolve, 150))
          return repositories.requests.list(companyId)
        },
      },
    }
    queueShared(PIXEL)
    render(
      <App
        repositories={slow}
        companyId={DEV_COMPANY_ID}
        router="memory"
        initialPath="/requests"
      />,
    )
    expect(await screen.findByText(/already on REQ-0001/)).toBeInTheDocument()
    expect(await repositories.requests.list(DEV_COMPANY_ID)).toHaveLength(1)
  })
})

/** Three pages, each a different picture, so "which one" is a real question. */
const threePages = (state: MemoryState): void => {
  const urls = ['b25l', 'dHdv', 'dGhyZWU='].map((body) => `data:image/jpeg;base64,${body}`)
  state.requests.push(
    stored({
      pages: urls.map((_url, at) => ({ ...page(`f${at}`), id: `pg_${at}`, assetId: `as_${at}` })),
    }),
  )
  urls.forEach((dataUrl, at) =>
    state.assets.push({
      id: `as_${at}`,
      companyId: DEV_COMPANY_ID,
      kind: 'request_page',
      dataUrl,
      createdAt: '2026-12-20T09:00:00.000Z',
    }),
  )
}

const shownPage = (): string | null | undefined =>
  screen.getByRole('dialog').querySelector('img')?.getAttribute('src')

/** One finger, down to up, across the full-screen page. */
const swipe = (dx: number, dy: number): void => {
  const stage = screen.getByTestId('page-stage')
  fireEvent.pointerDown(stage, { pointerId: 1, clientX: 200, clientY: 300 })
  fireEvent.pointerMove(stage, { pointerId: 1, clientX: 200 + dx, clientY: 300 + dy })
  fireEvent.pointerUp(stage, { pointerId: 1, clientX: 200 + dx, clientY: 300 + dy })
}

describe('Guard — the list is a gallery', () => {
  beforeEach(() => localStorage.removeItem('docflow.requestsView'))

  it('makes the small picture once, on add, and draws the list from it', async () => {
    const user = userEvent.setup()
    shrink.mockResolvedValue(PIXEL)
    readImage.mockResolvedValue({ text: RFQ, partial: false })
    thumb.mockClear()
    const { repositories } = renderAt('/requests')
    await dropIn(user)
    await user.click(await screen.findByRole('button', { name: 'Done' }))

    const saved = (await repositories.requests.list(DEV_COMPANY_ID))[0]
    expect(saved?.pages[0]?.thumb, 'not kept with the page').toBe(THUMB)
    const face = await screen.findByRole('button', { name: /^Pages of REQ-0001/ })
    expect(face.querySelector('img')).toHaveAttribute('src', THUMB)
    expect(thumb).toHaveBeenCalledTimes(1)
  })

  it('gives every row a picture or words, never an empty frame', async () => {
    renderAt('/requests', (state) => {
      // A page older than thumbnails: its full picture.
      withRequest(stored({ id: 'r1', number: 'REQ-0001' }))(state)
      // Pasted: its own first lines.
      const { assetId: _none, ...words } = page('w')
      state.requests.push(
        stored({ id: 'r2', number: 'REQ-0002', pages: [{ ...words, text: 'Dear sir, kindly quote' }] }),
      )
      // Its picture is gone: says so, and what had been read.
      state.requests.push(
        stored({ id: 'r3', number: 'REQ-0003', pages: [{ ...page('g'), assetId: 'as_gone' }] }),
      )
      // Pasted before pasted words were kept at all.
      state.requests.push(stored({ id: 'r4', number: 'REQ-0004', pages: [] }))
    })
    const face = (n: number) => screen.getByRole('button', { name: new RegExp(`^Pages of REQ-000${n}`) })
    await screen.findByRole('button', { name: /^Pages of REQ-0001/ })
    expect(face(1).querySelector('img')).toHaveAttribute('src', PIXEL)
    expect(face(2)).toHaveTextContent('Dear sir, kindly quote')
    expect(face(3)).toHaveTextContent(/missing its picture.*32A66-10101/)
    expect(face(4)).toHaveTextContent('Hydraulic hose assembly')
  })

  it('says how many pages there are, on the picture', async () => {
    renderAt('/requests', threePages)
    expect(await screen.findByRole('button', { name: /^Pages of REQ-0001/ })).toHaveTextContent('3')
  })

  it('switches to tiles, and is still tiles on the next visit', async () => {
    const user = userEvent.setup()
    renderAt('/requests', withRequest(stored()))
    await user.click(await screen.findByRole('button', { name: 'Tiles' }))
    // Pure pictures: the row of words is gone.
    expect(screen.getByRole('button', { name: /^Pages of REQ-0001/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^REQ-0001/ })).toBeNull()
    cleanup()

    renderAt('/requests', withRequest(stored()))
    expect(await screen.findByRole('button', { name: 'Tiles' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('button', { name: /^REQ-0001/ })).toBeNull()
  })
})

describe('Guard — a tap on the picture opens the picture', () => {
  beforeEach(() => localStorage.removeItem('docflow.requestsView'))

  it('goes straight to full screen at full size, with the details one tap on', async () => {
    const user = userEvent.setup()
    renderAt('/requests', (state) => {
      withRequest(stored({ pages: [{ ...page('x'), thumb: THUMB }] }))(state)
    })
    await user.click(await screen.findByRole('button', { name: /^Pages of REQ-0001/ }))

    // The FULL picture, not the small one, and not the details screen.
    expect(shownPage()).toBe(PIXEL)
    expect(screen.getByRole('dialog').parentElement).toBe(document.body)

    await user.click(screen.getByRole('button', { name: 'Details' }))
    expect(await screen.findByRole('heading', { name: 'REQ-0001' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('swipes between pages, stops at the ends, and swipes down to close', async () => {
    const user = userEvent.setup()
    renderAt('/requests', threePages)
    await user.click(await screen.findByRole('button', { name: /^Pages of REQ-0001/ }))

    await waitFor(() => expect(shownPage()).toContain('b25l'))
    swipe(120, 0)
    expect(shownPage(), 'ran off the front').toContain('b25l')
    swipe(-120, 0)
    await waitFor(() => expect(shownPage()).toContain('dHdv'))
    swipe(-20, 0)
    expect(shownPage(), 'a wobble turned the page').toContain('dHdv')
    swipe(-120, 0)
    swipe(-120, 0)
    await waitFor(() => expect(shownPage()).toContain('dGhyZWU='))
    expect(screen.getByText('3 of 3')).toBeInTheDocument()

    swipe(0, 160)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('zooms on a pinch, and a zoomed page moves rather than turning or closing', async () => {
    const user = userEvent.setup()
    renderAt('/requests', threePages)
    await user.click(await screen.findByRole('button', { name: /^Pages of REQ-0001/ }))
    const stage = screen.getByTestId('page-stage')
    const moved = () => (stage.firstElementChild as HTMLElement).style.transform

    fireEvent.pointerDown(stage, { pointerId: 1, clientX: 100, clientY: 300 })
    fireEvent.pointerDown(stage, { pointerId: 2, clientX: 200, clientY: 300 })
    fireEvent.pointerMove(stage, { pointerId: 2, clientX: 300, clientY: 300 })
    expect(moved()).toContain('scale(2)')
    fireEvent.pointerUp(stage, { pointerId: 2, clientX: 300, clientY: 300 })
    fireEvent.pointerUp(stage, { pointerId: 1, clientX: 100, clientY: 300 })

    swipe(-200, 0)
    swipe(0, 300)
    await waitFor(() => expect(shownPage()).toContain('b25l'))
    expect(moved()).toContain('scale(2)')
  })

  it('turns pages without a swipe too', async () => {
    const user = userEvent.setup()
    renderAt('/requests', threePages)
    await user.click(await screen.findByRole('button', { name: /^Pages of REQ-0001/ }))
    await user.click(screen.getByRole('button', { name: 'Next page' }))
    await waitFor(() => expect(shownPage()).toContain('dHdv'))
    await user.keyboard('{ArrowRight}')
    await waitFor(() => expect(shownPage()).toContain('dGhyZWU='))
  })
})

describe('Guard — the request leads with its pages', () => {
  it('puts them before the details, and opens the one that was tapped', async () => {
    const user = userEvent.setup()
    renderAt('/requests/req_seed', threePages)
    const second = await screen.findByRole('button', { name: 'Page 2 of this enquiry' })
    const after = (label: string): boolean =>
      (second.compareDocumentPosition(screen.getByText(label)) &
        Node.DOCUMENT_POSITION_FOLLOWING) !==
      0
    expect(after('Who asked')).toBe(true)
    expect(after('Came in')).toBe(true)
    await user.click(second)
    expect(shownPage()).toContain('dHdv')
  })
})

describe('Guard — search says which page, and points at it', () => {
  const words = ['one', 'two', 'three', 'Deliver to Agbara 32A66-10101', 'five']
  const five = (picture: boolean) => (state: MemoryState) => {
    state.requests.push(
      stored({
        lineItems: [],
        pages: words.map((text, at) => ({
          id: `pg_${at}`,
          ...(picture ? { assetId: `as_${at}`, thumb: THUMB } : {}),
          text,
          ...(at === 3 ? { words: [[11, 17, 0.4, 0.5, 0.2, 0.04]] as const } : {}),
          addedAt: '2026-12-20T09:00:00.000Z',
        })),
      }),
    )
    if (picture) {
      for (const at of words.keys()) {
        state.assets.push({
          id: `as_${at}`,
          companyId: DEV_COMPANY_ID,
          kind: 'request_page',
          dataUrl: PIXEL,
          createdAt: '2026-12-20T09:00:00.000Z',
        })
      }
    }
  }

  it('names page 4 of 5, opens there, and boxes the word', async () => {
    const user = userEvent.setup()
    renderAt('/requests', five(true))
    await user.type(await screen.findByRole('searchbox'), 'agbara')
    expect(await screen.findByText('Page 4:')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Pages of REQ-0001/ }))
    const viewer = await screen.findByRole('dialog', { name: /REQ-0001/ })
    expect(within(viewer).getByRole('status')).toHaveTextContent('4 of 5')
    expect(within(viewer).getByText('Agbara', { selector: 'mark' })).toBeInTheDocument()
    fireEvent.load(within(viewer).getByRole('img'))
    expect(within(viewer).getAllByTestId('lit')).toHaveLength(1)

    // And from the details, which is the other way in.
    await user.click(within(viewer).getByRole('button', { name: 'Details' }))
    await user.click(await screen.findByRole('button', { name: /Found on page 4/ }))
    expect(await screen.findByText('4 of 5')).toBeInTheDocument()
  })

  it('lights the words on a page that was pasted', async () => {
    const user = userEvent.setup()
    renderAt('/requests', five(false))
    await user.type(await screen.findByRole('searchbox'), '6610101')
    await user.click(await screen.findByRole('button', { name: /Pages of REQ-0001/ }))
    const viewer = await screen.findByRole('dialog', { name: /REQ-0001/ })
    expect(within(viewer).getByText('66-10101', { selector: 'mark' })).toBeInTheDocument()
  })

  it('says the page from Home as well, and carries the search along', async () => {
    const user = userEvent.setup()
    renderAt('/', five(true))
    await user.type(await screen.findByRole('searchbox'), '32a66 101')
    await user.click(await screen.findByRole('button', { name: /REQ-0001.*Page 4:/ }))
    expect(await screen.findByRole('button', { name: /Found on page 4/ })).toBeInTheDocument()
  })

  it('stores every word of every page as read, with its place, and finds it with no network', async () => {
    const fetched = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'))
    const whole = `${RFQ}\nRegards, Ngozi Bello\nTerms: net 45, no deposit`
    readImage.mockResolvedValueOnce({
      text: whole,
      partial: false,
      words: [{ t: 'Ngozi', x: 0.1, y: 0.9, w: 0.1, h: 0.02 }],
    } as never)
    const user = userEvent.setup()
    const { state } = renderAt('/requests')
    await dropIn(user)
    await waitFor(() => expect(state.requests[0]?.pages[0]?.text).toBe(whole))
    const at = whole.indexOf('Ngozi')
    expect(state.requests[0]?.pages[0]?.words?.[0]?.slice(0, 2)).toEqual([at, at + 5])
    cleanup()

    // Reopened from the store: the words are what was kept, not what was in memory.
    render(
      <App
        repositories={createMemoryRepositories(state)}
        companyId={DEV_COMPANY_ID}
        router="memory"
        initialPath="/requests"
      />,
    )
    await user.type(await screen.findByRole('searchbox'), 'net 45')
    expect(await screen.findByText('Page 1:')).toBeInTheDocument()
    expect(fetched).not.toHaveBeenCalled()
    fetched.mockRestore()
  })
})

describe('Guard — the quotation is one tap from the picture', () => {
  beforeEach(() => localStorage.removeItem('docflow.requestsView'))
  const quote = { name: 'Create quotation · REQ-0001' }

  it.each(['Tiles', 'Gallery'])('makes one from the picture in the list, and links the two: %s', async (view) => {
    const user = userEvent.setup()
    const { repositories } = renderAt('/requests', withRequest(stored()))
    await user.click(await screen.findByRole('button', { name: view }))
    const make = await screen.findByRole('button', quote)
    // Twice, as people do.
    fireEvent.click(make)
    fireEvent.click(make)
    await waitFor(async () => expect((await repositories.requests.list(DEV_COMPANY_ID))[0]?.quotationId).toBeDefined())
    await waitFor(() => expect(screen.queryByRole('button', quote)).toBeNull())
    const made = await repositories.documents.listByType(DEV_COMPANY_ID, 'quotation')
    expect(made).toHaveLength(1)
    expect(made[0]).toMatchObject({ status: 'draft', issuedReference: null })
    expect(made[0]?.lineItems.map(({ quantityMilli }) => quantityMilli)).toEqual(stored().lineItems.map(({ quantityMilli }) => quantityMilli))
    expect(made[0]?.lineItems.some(({ unitPriceMinor }) => unitPriceMinor !== undefined), 'a price nobody said').toBe(false)
    expect((await repositories.requests.list(DEV_COMPANY_ID))[0]?.quotationId).toBe(made[0]?.id)
  })

  it('makes one from the picture opened full screen', async () => {
    const user = userEvent.setup()
    const { repositories } = renderAt('/requests', withRequest(stored()))
    await user.click(await screen.findByRole('button', { name: /^Pages of REQ-0001/ }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Create quotation' }))
    await waitFor(async () => expect(await repositories.documents.listByType(DEV_COMPANY_ID, 'quotation')).toHaveLength(1))
  })

  it('opens the one it has, and makes another only when that was cancelled', async () => {
    renderAt('/requests', (state) => {
      withRequest(stored({ quotationId: 'q1' }))(state)
      state.requests.push(stored({ id: 'r2', number: 'REQ-0002', quotationId: 'q2' }))
      state.documents.push(quotation('q1', 'issued'), quotation('q2', 'void'))
    })
    expect(await screen.findByRole('button', { name: 'Open the quotation · REQ-0001' })).toBeInTheDocument()
    expect(screen.queryByRole('button', quote)).toBeNull()
    expect(screen.getByRole('button', { name: 'Create quotation · REQ-0002' })).toBeInTheDocument()
  })
})
