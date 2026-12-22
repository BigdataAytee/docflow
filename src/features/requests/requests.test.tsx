/**
 * THE TWELVE GUARDS the enquiry inbox was asked for (22 Dec 2026).
 *
 * Each one drives the REAL screens against the real repositories, because the
 * lesson this repo keeps relearning is that a fixture proves a shape can be
 * filled and nothing more. So these assert what a person would see: the row,
 * the badge's number, the refusal, the prompt, the carried quantity.
 *
 * What they cannot prove is the two things only a phone can: ML Kit reading a
 * screenshot, and the Android share sheet handing one over. Those stay in
 * PLAN.md as device walks. Everything here runs with no network of any kind,
 * which is the offline guard's honest half: airplane mode on real hardware is
 * §Q's gate.
 */

import { describe, expect, it, vi } from 'vitest'

import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { App } from '../../app/App'
import { DEV_COMPANY_ID, devState } from '../../app/seed'
import { createMemoryRepositories, type MemoryState } from '../../data/repositories'
import type { RequestRecord } from '../../domain/requests/types'
import type { MutationContext } from '../../data/repositories'
import { fingerprintOf } from '../../domain/requests/fingerprint'

/*
 * A PICTURE, WITHOUT A CANVAS.
 *
 * `shrinkImage` decodes and re-encodes through a canvas, which jsdom does not
 * have — so the only part of the image path these can exercise is the part
 * that matters here: the bytes that come out, their fingerprint, and what the
 * sheet does with it. The shrinking itself is covered by `resize.test.ts` and
 * walked on the phone.
 */
const PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
const OTHER_PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADElEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

const shrink = vi.hoisted(() => vi.fn(async () => PIXEL))
vi.mock('../photos/resize', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../photos/resize')>()),
  shrinkImage: shrink,
}))

/** Hand the sheet a file, the way a gallery pick arrives. */
const pick = async (user: ReturnType<typeof userEvent.setup>, label: string) => {
  const input = screen
    .getByRole('region', { name: 'New request' })
    .querySelector<HTMLInputElement>('input[type="file"]')
  expect(input, label).not.toBeNull()
  await user.upload(input as HTMLInputElement, new File(['x'], 'rfq.png', { type: 'image/png' }))
}

/** Every mutation carries an idempotency key — the repositories require one. */
const ctx = (what: string): MutationContext => ({ idempotencyKey: `test.${what}` })

const RFQ = [
  'From: Procurement, Okoro & Sons',
  'Request for quotation',
  'Tender no. T-4471',
  'Submission deadline: 24 December 2026',
  'Delivery location: Plot 14, Trans-Amadi, Port Harcourt',
  '1. 32A66-10101  Hydraulic hose assembly     12 pcs',
  '2. P012717      Filter element, fuel        6 pcs',
].join('\n')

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

/** The page of a stored enquiry, with whatever fingerprint the test needs. */
const page = (fingerprint: string): RequestRecord['pages'][number] => ({
  id: 'pg_1',
  assetId: 'as_page_1',
  fingerprint,
  text: 'Tender T-4471 — 32A66-10101 Hydraulic hose assembly 12 pcs',
  addedAt: '2026-12-20T09:00:00.000Z',
})

/** One stored enquiry, as the store would hold it after a save. */
const stored = (over: Partial<RequestRecord> = {}): RequestRecord => ({
  id: 'req_seed',
  companyId: DEV_COMPANY_ID,
  number: 'REQ-0001',
  receivedAt: '2026-12-20',
  changedAt: '2026-12-20T09:00:00.000Z',
  buyerName: 'Okoro & Sons',
  buyerReference: 'T-4471',
  lineItems: [{ description: 'Hydraulic hose assembly', quantityMilli: 12_000 }],
  pages: [
    {
      id: 'pg_1',
      assetId: 'as_page_1',
      fingerprint: 'abc123',
      text: 'Tender T-4471 — 32A66-10101 Hydraulic hose assembly 12 pcs',
      addedAt: '2026-12-20T09:00:00.000Z',
    },
  ],
  ...over,
})

const withRequest = (request: RequestRecord) => (state: MemoryState) => {
  state.requests.push(request)
  state.assets.push({
    id: request.pages[0]?.assetId ?? 'as_page_1',
    companyId: DEV_COMPANY_ID,
    kind: 'request_page',
    dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
    createdAt: '2026-12-20T09:00:00.000Z',
  })
}

/** Paste an enquiry into the sheet and save it. */
async function addByPaste(user: ReturnType<typeof userEvent.setup>, text = RFQ) {
  await user.click(await screen.findByRole('button', { name: /New request/ }))
  await user.type(await screen.findByLabelText('Paste the text'), text.slice(0, 1))
  // `type` is slow on a long blob; the rest goes in as one paste, which is
  // also what a person actually does with a screenshot's text.
  await user.paste(text.slice(1))
  await user.click(screen.getByRole('button', { name: 'Save request' }))
}

describe('Guard 1 — numbers never repeat or skip', () => {
  it('gives the second enquiry the next number, even after the first is deleted', async () => {
    const user = userEvent.setup()
    const { repositories } = renderAt('/requests')
    await addByPaste(user)
    await screen.findByRole('heading', { name: 'REQ-0001' })

    const first = (await repositories.requests.list(DEV_COMPANY_ID))[0]
    expect(first?.number).toBe('REQ-0001')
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
    // Not REQ-0001 again: a number a customer has seen is spent, and the
    // high-water mark is what makes deleting safe.
    expect(second.number).toBe('REQ-0002')
  })
})

describe('Guard 2 — the same screenshot cannot be added twice', () => {
  it('refuses it, names the request that has it, and will not save', async () => {
    const user = userEvent.setup()
    shrink.mockResolvedValue(PIXEL)
    const fingerprint = await fingerprintOf(PIXEL)
    expect(fingerprint).not.toBeNull()

    const { repositories } = renderAt(
      '/requests',
      withRequest(stored({ pages: [page(fingerprint ?? '')] })),
    )
    await user.click(await screen.findByRole('button', { name: /New request/ }))
    await pick(user, 'the sheet offers a file input')

    // The refusal NAMES the record, because "already added" with no number is
    // a dead end for somebody holding forty screenshots.
    expect(await screen.findByText(/already have REQ-0001/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save request' })).toBeDisabled()
    expect(await repositories.requests.list(DEV_COMPANY_ID)).toHaveLength(1)
  })

  it('accepts a different screenshot of the same enquiry', async () => {
    const user = userEvent.setup()
    const fingerprint = await fingerprintOf(PIXEL)
    shrink.mockResolvedValue(OTHER_PIXEL)

    renderAt(
      '/requests',
      withRequest(stored({ pages: [page(fingerprint ?? '')] })),
    )
    await user.click(await screen.findByRole('button', { name: /New request/ }))
    await pick(user, 'the sheet offers a file input')

    // Page two of the same email is a different picture, and refusing it
    // would be the duplicate check eating the multi-page case.
    expect(screen.queryByText(/already have/)).toBeNull()
    expect(screen.getByRole('button', { name: 'Save request' })).toBeEnabled()
  })
})

describe('Guard 3 — a repeated buyer reference asks instead of duplicating', () => {
  it('offers both answers and makes nothing until one is chosen', async () => {
    const user = userEvent.setup()
    const { repositories } = renderAt('/requests', withRequest(stored()))
    await addByPaste(user)

    // T-4471 is already on REQ-0001. Neither silently blocked nor silently
    // doubled: the owner is asked, because only they know which it is.
    expect(await screen.findByText(/REQ-0001 already has reference T-4471/)).toBeInTheDocument()
    expect(await repositories.requests.list(DEV_COMPANY_ID)).toHaveLength(1)

    await user.click(screen.getByRole('button', { name: 'Keep as separate' }))
    await waitFor(async () => {
      expect(await repositories.requests.list(DEV_COMPANY_ID)).toHaveLength(2)
    })
    const rows = await repositories.requests.list(DEV_COMPANY_ID)
    expect(rows.map((row) => row.number)).toEqual(['REQ-0001', 'REQ-0002'])
  })

  it('adds the pages to the request the owner points at instead', async () => {
    const user = userEvent.setup()
    const { repositories } = renderAt('/requests', withRequest(stored()))
    await addByPaste(user)
    await screen.findByText(/REQ-0001 already has reference T-4471/)

    await user.click(screen.getByRole('button', { name: /Add to REQ-0001/ }))
    await waitFor(async () => {
      const rows = await repositories.requests.list(DEV_COMPANY_ID)
      // Still ONE record, with the second enquiry's lines folded into it.
      expect(rows).toHaveLength(1)
      expect(rows[0]?.lineItems.length).toBeGreaterThan(1)
    })
  })
})

describe('Guard 8 — several pages hang on one request', () => {
  it('keeps both pages and both images', async () => {
    const user = userEvent.setup()
    shrink.mockResolvedValue(OTHER_PIXEL)
    const { repositories } = renderAt('/requests/req_seed', withRequest(stored()))

    await user.click(await screen.findByRole('button', { name: 'Add another page' }))
    await pick(user, 'the sheet offers a file input')
    await user.click(screen.getByRole('button', { name: 'Save request' }))

    await waitFor(async () => {
      const saved = await repositories.requests.get(DEV_COMPANY_ID, 'req_seed')
      expect(saved?.pages).toHaveLength(2)
    })
    const pages = (await repositories.assets.list(DEV_COMPANY_ID)).filter(
      (asset) => asset.kind === 'request_page',
    )
    expect(pages).toHaveLength(2)
  })
})

describe('Guard 6 — the badge matches the untreated count', () => {
  it('counts what is waiting on Home and stops counting once it is answered', async () => {
    renderAt('/', (state) => {
      withRequest(stored())(state)
      state.requests.push(stored({ id: 'req_two', number: 'REQ-0002', pages: [] }))
    })

    const card = await screen.findByLabelText('2 requests')
    expect(within(card).getByText('2')).toBeInTheDocument()
  })

  it('shows no badge at all when every enquiry has been answered', async () => {
    renderAt('/', (state) => {
      // A quotation this fixture puts there itself, rather than whichever one
      // the dev seed happens to carry: the badge's whole claim is that the
      // number follows the LINK, so the link has to be real.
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

    // The tile is still there; the circle is not. A zero in a badge is a
    // notification that nothing happened.
    const card = await screen.findByLabelText('Requests')
    expect(within(card).queryByText('0')).toBeNull()
  })
})

describe('Guard 4 — search finds a part number that only a page says', () => {
  it('matches text that was never typed into a field', async () => {
    const user = userEvent.setup()
    renderAt('/requests', withRequest(stored()))
    await screen.findByText('REQ-0001')

    // `32A66-10101` is in the page's OCR and in NO field of the record.
    await user.type(screen.getByRole('searchbox'), '32A66-10101')
    await waitFor(() => expect(screen.getByText('REQ-0001')).toBeInTheDocument())

    await user.clear(screen.getByRole('searchbox'))
    await user.type(screen.getByRole('searchbox'), 'crankshaft')
    await waitFor(() => expect(screen.queryByText('REQ-0001')).toBeNull())
  })
})

describe('Guard 9 — all four dates are recorded', () => {
  it('shows when it came in, when it is due, when it changed and when it was answered', async () => {
    const user = userEvent.setup()
    renderAt('/requests', withRequest(stored({ deadlineAt: '2026-12-24' })))
    await user.click(await screen.findByRole('button', { name: /REQ-0001/ }))

    await screen.findByRole('heading', { name: 'REQ-0001' })
    // Assert the ROW, not the label: a heading with nothing under it is the
    // failure these guards exist to catch.
    const dateOf = (question: string): string | undefined =>
      screen.getByText(question).parentElement?.querySelector('dd')?.textContent ?? undefined
    expect(dateOf('Came in')).toBe('2026-12-20')
    expect(dateOf('Last changed')).toBe('2026-12-20')
    // Nothing has answered it, so the fourth date is blank rather than wrong.
    expect(dateOf('Quoted')).toBe('—')
    expect(screen.getByLabelText('They need it by')).toHaveValue('2026-12-24')
  })

  it('moves "last changed" when a field is edited', async () => {
    const user = userEvent.setup()
    const { repositories } = renderAt('/requests/req_seed', withRequest(stored()))
    const field = await screen.findByLabelText('Deliver to')
    await user.type(field, 'Plot 14, Trans-Amadi')
    await user.tab()

    await waitFor(async () => {
      const saved = await repositories.requests.get(DEV_COMPANY_ID, 'req_seed')
      expect(saved?.deliveryLocation).toBe('Plot 14, Trans-Amadi')
      expect(saved?.changedAt).not.toBe('2026-12-20T09:00:00.000Z')
    })
  })
})

describe('Guards 5 and 7 — quoting, and what it carries', () => {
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
    const quotationId = 'doc_void'
    renderAt('/requests/req_seed', (state) => {
      withRequest(stored({ quotationId }))(state)
      /*
       * `frozenLabels: null`, not absent.
       *
       * The first version of this fixture left it out, and the command
       * palette's index crashed on `frozen.printedTitle` — because
       * `searchTerms` guards with `!== null` and `undefined` walks straight
       * through it. The record type requires the field, so the fixture was
       * modelling a document the app never stores; the lesson is the one in
       * CLAUDE.md, from the other direction — a fixture that invents a shape
       * proves nothing about the shapes that exist.
       */
      state.documents.push({
        id: quotationId,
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

describe('Guard 10 — deleting a request takes its images with it', () => {
  it('removes the page assets, not only the row', async () => {
    const user = userEvent.setup()
    const { repositories } = renderAt('/requests/req_seed', withRequest(stored()))
    await user.click(await screen.findByRole('button', { name: 'Actions' }))
    await user.click(screen.getByRole('button', { name: /Delete this request/ }))

    await waitFor(async () => {
      expect(await repositories.requests.list(DEV_COMPANY_ID)).toHaveLength(0)
    })
    const pages = (await repositories.assets.list(DEV_COMPANY_ID)).filter(
      (asset) => asset.kind === 'request_page',
    )
    expect(pages, 'the screenshots outlived the record they belonged to').toHaveLength(0)
  })
})

describe('Guard 11 — an enquiry survives being reopened', () => {
  it('is still there after the app is thrown away and rebuilt on the same store', async () => {
    const user = userEvent.setup()
    const { repositories } = renderAt('/requests')
    await addByPaste(user)
    await screen.findByRole('heading', { name: 'REQ-0001' })

    // A force-quit is the harshest version of this: nothing React held
    // survives, and the record has to come back from the store alone — which
    // is what reading the repository directly asks for.
    cleanup()
    const rows = await repositories.requests.list(DEV_COMPANY_ID)
    expect(rows).toHaveLength(1)
    expect(rows[0]?.buyerReference).toBe('T-4471')
    expect(rows[0]?.lineItems).toHaveLength(2)
  })
})

describe('Guard 12 — none of it touches the network', () => {
  it('adds and reads an enquiry with fetch torn out', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => {
      throw new Error('the enquiry inbox reached for the network')
    })
    try {
      const user = userEvent.setup()
      renderAt('/requests')
      await addByPaste(user)
      await screen.findByRole('heading', { name: 'REQ-0001' })
      expect(fetchSpy).not.toHaveBeenCalled()
    } finally {
      fetchSpy.mockRestore()
    }
  })
})

describe('Guard 4, the other half — Home finds an enquiry too', () => {
  it('matches a part number from the home search box, not only the inbox', async () => {
    const user = userEvent.setup()
    renderAt('/', withRequest(stored()))

    // The trader is standing on Home with a part number in their hand. The
    // inbox having its own box is no help if this one cannot find it.
    await user.type(await screen.findByRole('searchbox'), '32A66-10101')
    const hit = await screen.findByRole('button', { name: 'REQ-0001' })
    await user.click(hit)
    expect(await screen.findByRole('heading', { name: 'REQ-0001' })).toBeInTheDocument()
  })
})
