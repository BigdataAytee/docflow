import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { CompanyProvider } from '../../../app/context'
import { createMemoryRepositories, emptyState } from '../../../data/repositories'
import { LockGate } from './LockGate'
import { LockSetting } from './LockSetting'

const device = { available: vi.fn(async () => true), enrol: vi.fn(async (): Promise<string | null> => 'k2'), verify: vi.fn(async () => true) }
const show = (what: React.ReactNode) =>
  render(
    <CompanyProvider companyId="co" repositories={createMemoryRepositories(emptyState())} profile={{ locale: 'EN-NG' }}>
      {what}
    </CompanyProvider>,
  )
const gate = () => show(<LockGate device={device}><input aria-label="Description" /></LockGate>)
let seen: DocumentVisibilityState = 'visible'
const turnTo = (next: DocumentVisibilityState): void => {
  seen = next
  act(() => void document.dispatchEvent(new Event('visibilitychange')))
}

beforeEach(() => {
  localStorage.clear()
  seen = 'visible'
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => seen)
  device.available.mockResolvedValue(true)
  device.enrol.mockResolvedValue('k2')
  device.verify.mockResolvedValue(true)
})
afterEach(() => vi.restoreAllMocks())

describe('the lock', () => {
  it('is not there until it is turned on, and turning it on asks first', async () => {
    gate()
    expect(screen.getByLabelText('Description')).toBeInTheDocument()
    show(<LockSetting device={device} />)
    device.enrol.mockResolvedValueOnce(null)
    const control = await screen.findByRole('switch', { name: 'Lock DocFlow' })
    fireEvent.click(control)
    expect(await screen.findByRole('alert')).toHaveTextContent('the lock is still off')
    expect(localStorage.getItem('docflow.lock')).toBeNull()
    fireEvent.click(control)
    await waitFor(() => expect(control).toHaveAttribute('aria-checked', 'true'))
    expect(localStorage.getItem('docflow.lock')).toBe('k2')
  })

  it('is not offered on a device with no lock of its own', async () => {
    device.available.mockResolvedValue(false)
    show(<LockSetting device={device} />)
    await act(async () => undefined)
    expect(screen.queryByRole('switch')).toBeNull()
  })

  it('draws nothing behind it when opened, and stays shut on a refusal', async () => {
    localStorage.setItem('docflow.lock', 'k1')
    device.verify.mockResolvedValueOnce(false)
    gate()
    expect(screen.queryByLabelText('Description')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Unlock' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.queryByLabelText('Description')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Set it up again/ }))
    expect(await screen.findByLabelText('Description')).toBeInTheDocument()
    expect(localStorage.getItem('docflow.lock')).toBe('k2')
  })

  it('comes back over what was half typed, which is still there after, and out of reach until', async () => {
    localStorage.setItem('docflow.lock', 'k1')
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000)
    const { container } = gate()
    fireEvent.click(screen.getByRole('button', { name: 'Unlock' }))
    fireEvent.change(await screen.findByLabelText('Description'), { target: { value: 'Ten bags' } })
    turnTo('hidden')
    now.mockReturnValue(20_000)
    turnTo('visible')
    expect(screen.queryByRole('button', { name: 'Unlock' })).toBeNull()
    turnTo('hidden')
    now.mockReturnValue(60_000)
    turnTo('visible')
    expect(screen.getByRole('button', { name: 'Unlock' })).toBeInTheDocument()
    expect(container).toHaveAttribute('inert')
    fireEvent.click(screen.getByRole('button', { name: 'Unlock' }))
    await waitFor(() => expect(container).not.toHaveAttribute('inert'))
    expect(screen.getByLabelText('Description')).toHaveValue('Ten bags')
  })

  it('opens by itself no more once the device has lost its own lock', async () => {
    localStorage.setItem('docflow.lock', 'k1')
    device.available.mockResolvedValue(false)
    gate()
    fireEvent.click(screen.getByRole('button', { name: 'Unlock' }))
    expect(await screen.findByLabelText('Description')).toBeInTheDocument()
    expect(localStorage.getItem('docflow.lock')).toBeNull()
  })
})
