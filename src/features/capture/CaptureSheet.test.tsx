/**
 * The review screen, as a gate (§N).
 *
 * §N's rule is not "a review screen exists", it is "nothing issues a
 * document, creates a payment, updates a customer or completes a delivery
 * without confirmation". So these assert what the sheet REFUSES to do, not
 * what it draws: the failures that matter here are a value reaching a draft
 * that nobody saw, and a blank being filled in on the way.
 */

import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { CaptureSheet } from './CaptureSheet'
import { CaptureError, type CapturePorts, available, unavailable } from './port'
import { CompanyProvider } from '../../app/context'
import { createMemoryRepositories } from '../../data/repositories'
import { regionProfile } from '../settings/region'

afterEach(cleanup)

const portsThatHear = (text: string, partial = false): CapturePorts => ({
  speech: {
    availability: () => Promise.resolve(available()),
    listen: () => Promise.resolve({ text, partial }),
    stop: () => Promise.resolve(),
  },
  text: {
    availability: () => Promise.resolve(available()),
    readImage: () => Promise.resolve({ text, partial }),
  },
})

const portsThatRefuse = (why: Parameters<typeof unavailable>[0]): CapturePorts => ({
  speech: {
    availability: () => Promise.resolve(unavailable(why)),
    listen: () => Promise.reject(new CaptureError(why)),
    stop: () => Promise.resolve(),
  },
  text: {
    availability: () => Promise.resolve(unavailable(why)),
    readImage: () => Promise.reject(new CaptureError(why)),
  },
})

const show = (ports: CapturePorts, onConfirmed = vi.fn(), kind: 'speak' | 'scan' = 'speak') => {
  render(
    <CompanyProvider
      companyId="co_1"
      repositories={createMemoryRepositories()}
      profile={regionProfile('NG')}
    >
      <CaptureSheet
        kind={kind}
        ports={ports}
        currency="NGN"
        onClose={vi.fn()}
        onConfirmed={onConfirmed}
      />
    </CompanyProvider>,
  )
  return onConfirmed
}

const SPOKEN = 'Invoice for Okoro, 20 bags of cement at 5000 each'

describe('Nothing reaches a draft without confirmation (§N)', () => {
  /**
   * THE ONE THIS FILE IS FOR. The words arrive, the lines are extracted, and
   * the caller hears NOTHING until a person has pressed the button.
   */
  it('hands back nothing until the button is pressed', async () => {
    const onConfirmed = show(portsThatHear(SPOKEN))

    await screen.findByText(/Okoro/)
    expect(onConfirmed, 'an extraction reached the caller unreviewed').not.toHaveBeenCalled()
  })

  it('hands back the lines once it is pressed', async () => {
    const user = userEvent.setup()
    const onConfirmed = show(portsThatHear(SPOKEN))

    await user.click(await screen.findByRole('button', { name: /Create the draft/ }))
    expect(onConfirmed).toHaveBeenCalledTimes(1)
    const result = onConfirmed.mock.calls[0]?.[0]
    expect(result.items.length).toBeGreaterThan(0)
  })

  /** §D.5: "delivery note for Okoro" makes a WAYBILL, not an invoice. */
  it('carries the type the words named', async () => {
    const user = userEvent.setup()
    const onConfirmed = show(portsThatHear('Delivery note for Okoro, 20 bags of cement'))

    await user.click(await screen.findByRole('button', { name: /Create the draft/ }))
    expect(onConfirmed.mock.calls[0]?.[0].type).toBe('waybill')
  })
})

describe('The original text is preserved, verbatim (§N)', () => {
  /**
   * The only way to tell a mis-HEARING from a mis-PARSE. "20 bags" read as
   * "20 bugs" and "twenty bags" read as "20 bags" look identical in the list
   * of lines and need completely different fixes.
   */
  it('shows exactly what the phone heard', async () => {
    show(portsThatHear(SPOKEN))
    const original = await screen.findByText(SPOKEN)
    expect(original).toBeInTheDocument()
  })
})

describe('Missing values stay missing (§N)', () => {
  /**
   * A price that was not spoken is BLANK, never zero and never guessed. A
   * zero on a document claims the goods were free, which is a worse lie than
   * an empty box asking for the number.
   */
  it('leaves an unspoken price empty rather than zero', async () => {
    const user = userEvent.setup()
    const onConfirmed = show(portsThatHear('Invoice for Okoro, 20 bags of cement'))

    await user.click(await screen.findByRole('button', { name: /Create the draft/ }))
    const items = onConfirmed.mock.calls[0]?.[0].items
    expect(items[0]?.unitPriceMinor, 'a price nobody said was invented').toBeUndefined()
  })

  /** And no customer is no customer — not a blank string standing in. */
  it('passes no customer when none was heard', async () => {
    const user = userEvent.setup()
    const onConfirmed = show(portsThatHear('20 bags of cement at 5000 each'))

    await user.click(await screen.findByRole('button', { name: /Create the draft/ }))
    expect(onConfirmed.mock.calls[0]?.[0].customerName).toBeUndefined()
  })
})

describe('What a person types wins (§N)', () => {
  it('carries an edited description through', async () => {
    const user = userEvent.setup()
    const onConfirmed = show(portsThatHear(SPOKEN))

    const field = (await screen.findAllByLabelText(/Description|Item/i))[0]
    expect(field).toBeDefined()
    await user.clear(field!)
    await user.type(field!, 'Dangote cement')
    await user.click(screen.getByRole('button', { name: /Create the draft/ }))

    expect(onConfirmed.mock.calls[0]?.[0].items[0]?.description).toBe('Dangote cement')
  })
})

describe('A refusal explains itself and leaves a way on (§N)', () => {
  /**
   * THE ONE §N EXISTS FOR. A phone that can only transcribe by sending the
   * audio away is told so plainly — never "check your connection", which
   * would invite a retry that cannot work and implies the app would use the
   * network if it could.
   */
  it('says plainly when the phone can only do it online', async () => {
    show(portsThatRefuse('not_on_device'))

    const said = await screen.findByRole('alert')
    expect(said.textContent ?? '').toMatch(/sending the recording away/i)
    expect(said.textContent ?? '', 'a refusal was dressed up as a connection problem').not.toMatch(
      /connection|offline|internet/i,
    )
  })

  it.each(['no_permission', 'no_engine', 'engine_failed', 'not_native'] as const)(
    'explains %s rather than failing silently',
    async (why) => {
      show(portsThatRefuse(why))
      const said = await screen.findByRole('alert')
      expect((said.textContent ?? '').length).toBeGreaterThan(10)
    },
  )

  /** §N's "never a dead button": every refusal still offers the way on. */
  it('offers to continue manually', async () => {
    show(portsThatRefuse('no_engine'))
    expect(await screen.findByRole('button', { name: /Continue manually/ })).toBeInTheDocument()
  })
})

describe('A half-heard sentence is worth more than an error (§N)', () => {
  /**
   * "Failure always offers Continue manually WITH WHATEVER WAS RECOVERED."
   * A partial result shows the lines it caught AND says it is partial, so
   * nobody assumes the list is complete.
   */
  it('reviews what was caught and says it was partial', async () => {
    show(portsThatHear(SPOKEN, true))

    await screen.findByText(/Okoro/)
    expect(screen.getByText(/Only part of this came through/)).toBeInTheDocument()
  })
})

describe('Nothing readable is still not an error (§N)', () => {
  it('offers to type it when nothing could be read', async () => {
    show(portsThatHear('...'))
    expect(await screen.findByText(/Nothing could be read/)).toBeInTheDocument()
  })

  /** And the confirm is unavailable, because there is nothing to confirm. */
  it('will not create a draft from nothing', async () => {
    show(portsThatHear('...'))
    const confirm = await screen.findByRole('button', { name: /Create the draft/ })
    expect(confirm).toBeDisabled()
  })
})


/**
 * THE GALLERY §N KEEPS WHERE NOTHING CAN READ A PICTURE.
 *
 * §N's Scan paragraph: "The web app keeps a gallery/file entry point;
 * browser-local inference is a separate tested adapter; where unavailable,
 * manual entry remains and the limitation is stated." The ladder says the
 * same thing for a phone: Tier C's Scan column is "Gallery/manual".
 *
 * So these assert the three halves of that sentence together — the entry
 * point is OFFERED, the limitation is STATED, and typing still works — plus
 * the one thing a picture nobody can read must never become: a line in a
 * draft that has no name and no way to be given one.
 */
describe('A picture that cannot be read can still be chosen (§N)', () => {
  /**
   * jsdom has no canvas and no `createImageBitmap`, so `shrinkItemPhoto`
   * cannot run here — the same split the signature pad, the delivery photo
   * and the per-line camera use: the arithmetic is property-tested on its
   * own, and this drives the wiring around it.
   */
  const stubShrink = () => {
    const bitmap = { width: 4032, height: 3024, close: () => undefined } as unknown as ImageBitmap
    vi.stubGlobal('createImageBitmap', async () => bitmap)
    const toDataURL = vi.fn(() => 'data:image/jpeg;base64,PICTURE')
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage: () => undefined,
    } as unknown as CanvasRenderingContext2D)
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(toDataURL)
    // A page is packed without holding the screen still; the rest are not.
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) => done(new Blob(['PICTURE'], { type: 'image/jpeg' })))
    return toDataURL
  }

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  const shot = () => new File(['pretend-jpeg-bytes'], 'order.jpg', { type: 'image/jpeg' })
  const fileInput = () =>
    document.querySelector<HTMLInputElement>('input[type="file"]:not([capture])')

  it.each(['not_native', 'no_engine', 'not_on_device'] as const)(
    'offers the gallery when %s, and says why in the same breath',
    async (why) => {
      show(portsThatRefuse(why), vi.fn(), 'scan')

      expect(
        await screen.findByRole('button', { name: /Choose a picture/ }),
        'the entry point §N keeps on the web and on Tier C was not offered',
      ).toBeInTheDocument()
      /* The limitation, before anything is tapped rather than after. */
      const said = await screen.findByRole('alert')
      expect((said.textContent ?? '').length).toBeGreaterThan(10)
      /* And §N's "manual entry remains" — never one way on. */
      expect(screen.getByRole('button', { name: /Continue manually/ })).toBeInTheDocument()
    },
  )

  /**
   * SPEAKING HAS NO GALLERY, and this is the test that says so.
   *
   * §N gives the web app a file entry point for a PICTURE. There is no file
   * somebody already has that stands in for a recording, so a browser's
   * microphone refusal stays a refusal — offering a chooser there would be a
   * control that cannot do what it says.
   */
  it('offers no chooser for speaking in a browser', async () => {
    show(portsThatRefuse('not_native'), vi.fn(), 'speak')

    await screen.findByRole('alert')
    expect(screen.queryByRole('button', { name: /Choose a picture/ })).toBeNull()
    expect(screen.getByRole('button', { name: /Continue manually/ })).toBeInTheDocument()
  })

  /**
   * A DECLINED CAMERA IS THE PERSON'S OWN ANSWER, not the device's. It is
   * given back to them as one, and the gallery is not used to work around it.
   */
  it('does not answer a declined camera with a chooser', async () => {
    show(portsThatRefuse('no_permission'), vi.fn(), 'scan')

    await screen.findByRole('alert')
    expect(screen.queryByRole('button', { name: /Choose a picture/ })).toBeNull()
  })

  it('shows the picture instead of claiming to have read it', async () => {
    const user = userEvent.setup()
    stubShrink()
    show(portsThatRefuse('not_native'), vi.fn(), 'scan')

    await user.click(await screen.findByRole('button', { name: /Choose a picture/ }))
    await user.upload(fileInput()!, shot())

    /* §N's "source image beside the editable result". */
    const picture = await screen.findByRole('img', { name: /picture you chose/i })
    expect(picture).toHaveAttribute('src', 'data:image/jpeg;base64,PICTURE')
    /*
     * AND NO "WHAT THE PHONE HEARD" BOX. Nothing was heard and nothing was
     * read; a box with that heading over an empty string would be the screen
     * claiming a reading that never happened.
     */
    expect(screen.queryByText(/What the phone heard/)).toBeNull()
  })

  /**
   * THE ONE THIS PATH EXISTS TO PREVENT.
   *
   * A line item's description is drawn as TEXT in the Items step — only the
   * photo and the delete button are controls — so a line that arrives with no
   * name cannot be given one, and the only way out of it is to delete the
   * line and lose the picture with it. The confirm refuses until the line has
   * a name.
   */
  it('will not hand over a line nobody named', async () => {
    const user = userEvent.setup()
    stubShrink()
    show(portsThatRefuse('not_native'), vi.fn(), 'scan')

    await user.click(await screen.findByRole('button', { name: /Choose a picture/ }))
    await user.upload(fileInput()!, shot())

    const create = await screen.findByRole('button', { name: /Create the draft/ })
    expect(create, 'a nameless line could reach the builder').toBeDisabled()
  })

  it('hands back the typed line with the picture on it', async () => {
    const user = userEvent.setup()
    const toDataURL = stubShrink()
    const onConfirmed = show(portsThatRefuse('not_native'), vi.fn(), 'scan')

    await user.click(await screen.findByRole('button', { name: /Choose a picture/ }))
    await user.upload(fileInput()!, shot())

    const description = (await screen.findAllByLabelText(/Description|Item/i))[0]
    await user.type(description!, '12 bundles of roofing sheets')
    await user.click(screen.getByRole('button', { name: /Create the draft/ }))

    const result = onConfirmed.mock.calls[0]?.[0]
    expect(result.items[0]?.description).toBe('12 bundles of roofing sheets')
    expect(result.photoDataUrl, 'the chosen picture was dropped at the sheet').toBe(
      'data:image/jpeg;base64,PICTURE',
    )
    /*
     * SHRUNK TO WHAT A LINE ITEM STORES, with the same function the Items
     * step uses — 640px at quality 0.7. A phone-sized original would be a
     * several-megabyte asset on a document that goes out over metered data.
     */
    expect(toDataURL).toHaveBeenCalledWith('image/jpeg', 0.7)
    /* NO PRICE AND NO CUSTOMER WERE INVENTED on the way (§N). */
    expect(result.items[0]?.unitPriceMinor).toBeUndefined()
    expect(result.customerName).toBeUndefined()
  })

  /** The camera only opens from a tap, so both ways in are offered first. */
  it('offers the camera and the gallery when it can read, and reads nothing yet', async () => {
    const ports = portsThatHear('10 bags of cement')
    const readImage = vi.spyOn(ports.text, 'readImage')
    show(ports, vi.fn(), 'scan')

    await screen.findByRole('button', { name: 'Take a photo' })
    expect(document.querySelectorAll('input[type="file"][capture="environment"]')).toHaveLength(1)
    expect(document.querySelectorAll('input[type="file"]:not([capture])')).toHaveLength(1)
    expect(screen.queryByRole('alert')).toBeNull()
    expect(readImage).not.toHaveBeenCalled()
  })

  it('reads the picture, shows it beside the words, and hands on only the lines', async () => {
    const user = userEvent.setup()
    stubShrink()
    const onConfirmed = show(portsThatHear('Invoice for Okoro\n10 bags of cement at 5000 each'), vi.fn(), 'scan')

    await screen.findByRole('button', { name: 'Take a photo' })
    await user.upload(document.querySelector<HTMLInputElement>('input[capture]')!, shot())
    await screen.findByRole('img', { name: /picture you chose/i })
    expect(screen.getByText('What the picture says')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Create the draft/ }))

    const result = onConfirmed.mock.calls[0]?.[0]
    expect(result.items[0]).toMatchObject({ quantityMilli: 10_000, unitPriceMinor: 500_000 })
    // A picture of the whole order is not a photo of its first line.
    expect(result.photoDataUrl).toBeUndefined()
  })

  it.each([
    ['nothing could be read', () => Promise.reject(new CaptureError('nothing_captured'))],
    ['there were words but no lines', () => Promise.resolve({ text: 'ok', partial: false })],
  ])('keeps the picture to type from when %s', async (_why, readImage) => {
    const user = userEvent.setup()
    stubShrink()
    const ports = portsThatHear('')
    const onConfirmed = show({ ...ports, text: { ...ports.text, readImage } }, vi.fn(), 'scan')
    await screen.findByRole('button', { name: 'Choose a picture' })
    await user.upload(document.querySelector<HTMLInputElement>('input[type="file"]:not([capture])')!, shot())
    await user.type((await screen.findAllByLabelText(/Description|Item/i))[0]!, 'Roofing sheets')
    await user.click(screen.getByRole('button', { name: /Create the draft/ }))
    expect(onConfirmed.mock.calls[0]?.[0].photoDataUrl).toBe('data:image/jpeg;base64,PICTURE')
  })

  it('says so when the file is not a picture, and stays put', async () => {
    /*
     * `applyAccept: false` because the input carries `accept="image/*"`, and
     * this library honours it exactly as a picker does. A browser still lets
     * somebody switch the picker to "All files", so the guard is reachable —
     * and `shrinkItemPhoto` is the only thing between a PDF and a line item
     * claiming to carry a photograph.
     */
    const user = userEvent.setup({ applyAccept: false })
    show(portsThatRefuse('not_native'), vi.fn(), 'scan')

    await user.click(await screen.findByRole('button', { name: /Choose a picture/ }))
    await user.upload(fileInput()!, new File(['%PDF-1.4'], 'order.pdf', { type: 'application/pdf' }))

    await waitFor(() =>
      expect(screen.getByText(/not a photo/i), 'a bad file failed silently').toBeInTheDocument(),
    )
    /* And the chooser is still there, because choosing again is the fix. */
    expect(screen.getByRole('button', { name: /Choose a picture/ })).toBeInTheDocument()
  })
})

/**
 * AVAILABILITY IS ASKED, which is what the port always said and nothing did.
 *
 * `SpeechPort.availability` and `TextRecognitionPort.availability` were
 * declared, documented as "asked before the button is offered", implemented
 * on the native side and in `unavailablePorts` — and called by nothing but
 * the fixtures in this file. A method a fixture implements reads as used,
 * which is the shape CLAUDE.md warns the declared-field sweep cannot see.
 */
describe('A capture that cannot run is not started (§N)', () => {
  const portsThatSayNoThenWork = (): CapturePorts => ({
    speech: {
      availability: () => Promise.resolve(unavailable('no_engine')),
      listen: () => Promise.resolve({ text: SPOKEN, partial: false }),
      stop: () => Promise.resolve(),
    },
    text: {
      availability: () => Promise.resolve(unavailable('no_engine')),
      readImage: () => Promise.resolve({ text: SPOKEN, partial: false }),
    },
  })

  it('never listens on a port that reports itself unavailable', async () => {
    show(portsThatSayNoThenWork())

    /*
     * The microphone session is the thing being prevented, and the screen is
     * how it shows: a port that said no is not asked to listen, so the words
     * its `listen` would have returned never appear.
     */
    await screen.findByRole('alert')
    expect(screen.queryByText(SPOKEN), 'a port that said no was asked to listen anyway').toBeNull()
  })
})

/**
 * THE SHEET IS DRAWN ABOVE THE APP, NOT INSIDE IT (§G).
 *
 * `Shell` wraps the routed page in `<main className="relative z-[1]">`, and
 * `position` plus `z-index` makes that main a STACKING CONTEXT: every
 * z-index inside it is sorted among its own siblings and the whole main is
 * then placed at 1. The bottom nav is main's sibling at `z-20`, so a sheet
 * written `z-50` INSIDE main still paints under the nav.
 *
 * On the phone that is the nav pill sitting on the sheet's bottom button:
 * "Create the draft" and "Continue manually" both land under it, and the tap
 * navigates away instead. It was found by walking the app at 390x844 — a
 * browser refused to click the button at all, reporting the nav as the thing
 * intercepting it — and no test here can see paint order or hit testing, so
 * what is asserted is the structure that decides it.
 */
describe('A sheet cannot be sorted under the navigation (§G)', () => {
  const insideAScreen = () =>
    render(
      <CompanyProvider
        companyId="co_1"
        repositories={createMemoryRepositories()}
        profile={regionProfile('NG')}
      >
        {/* Standing in for `Shell`'s own main, z-index and all. */}
        <main className="relative z-[1]">
          <CaptureSheet
            kind="scan"
            ports={portsThatRefuse('not_native')}
            currency="NGN"
            onClose={vi.fn()}
            onConfirmed={vi.fn()}
          />
        </main>
      </CompanyProvider>,
    )

  it('leaves the stacking context that would bury it', async () => {
    insideAScreen()

    const sheet = await screen.findByRole('dialog')
    expect(
      sheet.closest('main'),
      'the sheet was drawn inside the screen, where z-50 cannot beat the nav',
    ).toBeNull()
    expect(sheet.parentElement).toBe(document.body)
  })
})
