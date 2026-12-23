/** What the sheet does around the listener; the real one is in `tools/browser/listening.test.ts`. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { CompanyProvider } from '../../app/context'
import { App } from '../../app/App'
import { DEV_COMPANY_ID, devState } from '../../app/seed'
import { createMemoryRepositories } from '../../data/repositories'
import { regionProfile } from '../settings/region'
import { CaptureSheet } from './CaptureSheet'
import { CaptureError, type CapturePorts, type SpeechPort, available, unavailable, unavailablePorts } from './port'

afterEach(cleanup)

const listener = (over: Partial<SpeechPort>): CapturePorts => ({
  text: unavailablePorts('no_engine').text,
  speech: {
    availability: () => Promise.resolve(available()),
    listen: () => Promise.resolve({ text: '', partial: false }),
    stop: () => Promise.resolve(),
    ...over,
  },
})

const speak = (ports: CapturePorts) => {
  const onConfirmed = vi.fn()
  render(
    <CompanyProvider companyId="co_1" repositories={createMemoryRepositories()} profile={regionProfile('NG')}>
      <CaptureSheet
        kind="speak"
        ports={ports}
        currency="NGN"
        customers={[{ id: 'cus_1', name: 'Okoro & Sons' }]}
        onClose={vi.fn()}
        onConfirmed={onConfirmed}
      />
    </CompanyProvider>,
  )
  return onConfirmed
}

describe('speaking', () => {
  it('shows a price it could not place, rather than losing the line', async () => {
    speak(listener({
      listen: () => Promise.resolve({ text: 'Invoice for a Coro and Sons, putty bags of cement at 5,000 naira each, and three rolls of wire at 1200.', partial: false }),
    }))
    expect((await screen.findByRole('alert')).textContent).toContain('putty bags of cement at 5000')
  })

  it('offers the saved name it nearly heard, and takes it only when tapped', async () => {
    const onConfirmed = speak(listener({
      listen: () => Promise.resolve({ text: 'Three rolls of wire at 1200 for a Coro and Sons.', partial: false }),
    }))
    const near = await screen.findByRole('button', { name: 'Okoro & Sons' })
    expect((screen.getByLabelText('Customer') as HTMLInputElement).value).toBe('a Coro and Sons')
    fireEvent.click(near)
    fireEvent.click(screen.getByRole('button', { name: 'Create the draft' }))
    expect(onConfirmed.mock.calls[0]?.[0]).toMatchObject({ customerName: 'Okoro & Sons' })
  })

  it('downloads nothing until it is told to, and carries on after a lost connection', async () => {
    const fetch = vi.fn().mockRejectedValueOnce(new CaptureError('no_connection')).mockResolvedValue(undefined)
    const listen = vi.fn(() => Promise.resolve({ text: 'Three rolls of wire at 1200', partial: false }))
    speak(listener({ listen, download: { bytes: 57_825_593, held: () => Promise.resolve(false), fetch } }))
    await screen.findByText(/58 MB file once/)
    expect(fetch).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Download it' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(listen).toHaveBeenCalledOnce())
  })
})

const ports = vi.hoisted(() => ({ now: undefined as unknown }))
vi.mock('./ports', () => ({ capturePorts: () => ports.now }))

describe('the microphone on Home', () => {
  const home = async (speech: Partial<SpeechPort>) => {
    ports.now = listener(speech)
    const state = devState()
    state.companies[0] = { ...state.companies[0]!, name: 'Sola Ventures' }
    render(
      <App
        repositories={createMemoryRepositories(state)}
        companyId={DEV_COMPANY_ID}
        router="memory"
        initialPath="/"
      />,
    )
    await screen.findByRole('button', { name: 'Photograph a document' })
  }

  it('is there when this browser can listen', async () => {
    await home({})
    await screen.findByRole('button', { name: 'Say it out loud' })
  })

  it('is not there when it cannot', async () => {
    await home({ availability: () => Promise.resolve(unavailable('no_engine')) })
    await new Promise((settled) => setTimeout(settled, 50))
    expect(screen.queryByRole('button', { name: 'Say it out loud' })).toBeNull()
  })
})
