/** Screens that follow the first one: here at once when here, and never a dead end. */
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { createMemoryRepositories } from '../data/repositories'
import { CompanyProvider } from './context'
import { fetchTheRest, later } from './later'
import { DEV_COMPANY_ID, devState } from './seed'

const show = (what: JSX.Element) =>
  render(
    <CompanyProvider companyId={DEV_COMPANY_ID} repositories={createMemoryRepositories(devState())} profile={{ locale: 'EN-NG' }}>
      {what}
    </CompanyProvider>,
  )
const Page = ({ name }: { name: string }) => <p>The page of {name}</p>

describe('a screen that follows', () => {
  it('shows its shape, then itself, and is drawn at once when it is already here', async () => {
    const Screen = later(async () => ({ Page }))('Page')
    const first = show(<Screen name="Ada" />)
    expect(screen.getByRole('status')).toBeInTheDocument()
    expect(await screen.findByText('The page of Ada')).toBeInTheDocument()
    first.unmount()
    show(<Screen name="Bola" />)
    // No waiting: a skeleton between two screens is a flicker.
    expect(screen.getByText('The page of Bola')).toBeInTheDocument()
  })

  it('is fetched ahead, and one that fails then is asked for again', async () => {
    const load = vi.fn(async () => ({ Page })).mockRejectedValueOnce(new Error('no signal'))
    const Screen = later(load)('Page')
    await fetchTheRest()
    show(<Screen name="Ada" />)
    expect(await screen.findByText('The page of Ada')).toBeInTheDocument()
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('says so when it cannot be had, with a way to try again', async () => {
    const reload = vi.fn()
    vi.stubGlobal('location', { ...globalThis.location, reload })
    const Screen = later<{ Page: typeof Page }>(() => Promise.reject(new Error('no signal')))('Page')
    show(<Screen name="Ada" />)
    expect(await screen.findByText('This screen has not arrived yet')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(reload).toHaveBeenCalled()
    vi.unstubAllGlobals()
  })
})
